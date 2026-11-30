import contextlib
import copy
import importlib.util
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
from unittest.mock import Mock
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location(
    "public_catalog_import", Path(__file__).resolve().parents[1] / "import-public-catalog.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def source(key="commons-phone"):
    return {
        "key": key, "title": "真实型号 手机", "categoryName": "数码电子",
        "description": "公开设备资料，用于检验商品描述展示、检索和详情。",
        "sourceUrl": "https://www.wikidata.org/wiki/Q123",
        "images": [{
            "url": "https://upload.wikimedia.org/wikipedia/commons/a/aa/Phone.jpg",
            "sourcePage": "https://commons.wikimedia.org/wiki/File:Phone.jpg",
            "author": "Public photographer", "licenseName": "CC BY-SA 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        }],
    }


def prepared_item():
    record = module.normalize_catalog([source()])[0]
    image = {**record["images"][0], "localUrl": "/uploads/goods/public-catalog/" + "a" * 64 + ".jpg",
             "sha256": "a" * 64, "bytes": 100, "mimeType": "image/jpeg"}
    return {**record, "categoryId": 1, "downloadedImages": [image],
            "extraAttrs": module.import_metadata(record, [image], "2026-11-04T00:00:00+00:00")}


def preflight_rows():
    rows = [{"kind": "connection", "database": module.DATABASE, "port": 3307}]
    rows += [{"kind": "column", "table": table, "name": name}
             for table, columns in module.REQUIRED_COLUMNS.items() for name in columns]
    rows += [
        {"kind": "category", "id": 1, "name": "数码电子"},
        {"kind": "fixtureSource", "id": 6, "campusId": 1, "hashReady": 1},
        {"kind": "role", "id": 2, "name": "ROLE_USER"},
    ]
    return rows


class PublicCatalogImportTest(unittest.TestCase):
    def test_local_price_is_explicit_and_every_imported_image_is_attributed(self):
        row = source()
        row["images"].append({**row["images"][0],
                              "url": "https://upload.wikimedia.org/wikipedia/commons/b/bb/Phone2.jpg",
                              "author": "Second photographer"})
        record = module.normalize_catalog([row], {row["key"]: "45.67"})[0]
        self.assertEqual(record["title"], "【测试】真实型号 手机")
        self.assertEqual(record["price"], "45.67")
        description = record["listingDescription"]
        self.assertIn("本地测试标价，并非来源平台售价", description)
        self.assertIn("不代表本账号实拍或持有实物", description)
        self.assertIn("Public photographer", description)
        self.assertIn("Second photographer", description)
        self.assertEqual(description.count("CC BY-SA 4.0"), 2)

    def test_full_metadata_survives_description_truncation_and_image_selection(self):
        row = source()
        row["description"] = "型号资料" * 1200
        for index in [2, 3]:
            row["images"].append({**row["images"][0], "author": f"Photographer {index}"})
        record = module.normalize_catalog([row])[0]
        self.assertLessEqual(module.utf16_length(record["listingDescription"]), 2000)
        metadata = module.import_metadata(record, [{"localUrl": "/uploads/goods/test.jpg"}], "now")["import"]
        self.assertEqual(metadata["sourceDescription"], row["description"])
        self.assertEqual(metadata["sourceImages"], row["images"])
        self.assertEqual(metadata["priceKind"], "LOCAL_TEST")

    def test_duplicate_source_keys_are_rejected_even_beyond_selected_limit(self):
        with self.assertRaisesRegex(module.ImportFailure, "duplicate source key"):
            module.normalize_catalog([source(), source()], limit=1)

    def test_prices_cannot_silently_round_or_create_invalid_goods(self):
        for value in [True, None, "0", "-1", "NaN", "Infinity", "1.001", "100000000"]:
            with self.subTest(value=value), self.assertRaises(module.ImportFailure):
                module.normalize_catalog([source()], {"commons-phone": value})
        self.assertEqual(module.normalize_catalog([source()], {"commons-phone": "12.3"})[0]["price"], "12.30")

    def test_external_or_credentialed_media_and_redirects_are_rejected(self):
        for url in [
            "http://upload.wikimedia.org/a.jpg",
            "https://upload.wikimedia.org.attacker.test/a.jpg",
            "https://user:secret@upload.wikimedia.org/a.jpg",
            "https://upload.wikimedia.org:444/a.jpg",
            "file:///a.jpg", "https://127.0.0.1/a.jpg",
        ]:
            row = source()
            row["images"][0]["url"] = url
            with self.subTest(url=url), self.assertRaises(module.ImportFailure):
                module.normalize_catalog([row])

    def test_empty_attribution_and_overlong_title_are_not_silently_imported(self):
        for field in ["author", "licenseName", "licenseUrl", "sourcePage"]:
            row = source()
            row["images"][0][field] = ""
            with self.subTest(field=field), self.assertRaises(module.ImportFailure):
                module.normalize_catalog([row])
        row = source()
        row["title"] = "📚" * 50
        with self.assertRaises(module.ImportFailure):
            module.normalize_catalog([row])

    def test_sql_is_insert_only_and_rechecks_database_provenance(self):
        sql = module.build_import_sql([prepared_item()])
        self.assertIn("GET_LOCK('campus-public-catalog-v1'", sql)
        self.assertIn("START TRANSACTION", sql)
        self.assertIn("COMMIT", sql)
        self.assertIn("$.import.batchId", sql)
        self.assertIn("$.import.sourceKey", sql)
        self.assertIn("CAST(JSON_UNQUOTE", sql)
        self.assertIn("AND NOT EXISTS(SELECT 1 FROM t_goods", sql)
        self.assertNotIn("import-manifest", sql)
        self.assertNotRegex(sql, r"\b(?:UPDATE|DELETE|REPLACE|TRUNCATE)\s+(?:INTO\s+)?t_")
        self.assertNotRegex(sql, r"INSERT INTO (?:t_order|meetup_|credit_|t_review)")
        self.assertIn("s.password,s.campus_id", sql)
        self.assertIn("'APPROVED',0,0,0,1", sql)
        self.assertIn(",NULL,NULL,1,", sql)

    def test_untrusted_text_cannot_become_sql_syntax(self):
        record = prepared_item()
        dangerous = "商品'); DELETE FROM t_user; --"
        record["title"] = dangerous
        sql = module.build_import_sql([record])
        self.assertNotIn(dangerous, sql)
        self.assertIn(dangerous.encode("utf-8").hex(), sql)

    def test_same_named_nonfixture_or_foreign_import_owner_stops_preflight(self):
        rows = preflight_rows() + [
            {"kind": "account", "id": 90, "matchesFixture": 0, "campusId": 1}]
        with patch.object(module, "run_mysql", return_value=rows):
            with self.assertRaisesRegex(module.ImportFailure, "not this exact active fixture"):
                module.preflight()
        rows[-1]["matchesFixture"] = 1
        rows.append({"kind": "existing", "id": 100, "sellerId": 6, "key": "commons-phone", "deleted": 0})
        with patch.object(module, "run_mysql", return_value=rows):
            with self.assertRaisesRegex(module.ImportFailure, "another account"):
                module.preflight()

    def test_soft_deleted_or_offline_prior_import_still_counts_for_idempotence(self):
        rows = preflight_rows() + [
            {"kind": "account", "id": 90, "matchesFixture": 1, "campusId": 1},
            {"kind": "existing", "id": 100, "sellerId": 90, "key": "commons-phone", "deleted": 1}]
        with patch.object(module, "run_mysql", return_value=rows):
            self.assertEqual(module.preflight()["existing"]["commons-phone"]["id"], 100)

    def test_dry_run_never_downloads_or_executes_apply_sql(self):
        state = {"categories": {"数码电子": 1}, "existing": {}, "account": None, "campusId": 1}
        with patch.object(module, "read_json_file", return_value=[source()]), \
             patch.object(module, "preflight", return_value=state), \
             patch.object(module, "download_image") as download, \
             patch.object(module, "run_mysql") as mysql, \
             patch.object(module, "write_manifest") as manifest, \
             contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(module.main(["--dry-run"]), 0)
        download.assert_not_called()
        mysql.assert_not_called()
        manifest.assert_not_called()
        self.assertEqual(json.loads(output.getvalue())["mode"], "DRY_RUN")

    def test_mysql_password_is_only_in_subprocess_environment(self):
        secret = "unit-test-only-secret"
        completed = subprocess.CompletedProcess([], 0, '{"kind":"test"}\n', "")
        with patch.object(module.Path, "is_file", return_value=True), \
             patch.object(module, "read_json_file", return_value={"port": 3307, "appPassword": secret}), \
             patch.object(module.subprocess, "run", return_value=completed) as run:
            self.assertEqual(module.run_mysql("SELECT 1"), [{"kind": "test"}])
        arguments, options = run.call_args
        self.assertNotIn(secret, " ".join(arguments[0]))
        self.assertNotIn(secret, options["input"])
        # The environment dictionary is scrubbed in finally after subprocess execution.
        self.assertNotIn("MYSQL_PWD", options["env"])

    def test_only_reusable_licenses_and_canonical_https_links_are_accepted(self):
        row = source()
        row["images"][0]["licenseUrl"] = "http://creativecommons.org/licenses/by-sa/4.0/"
        normalized = module.normalize_catalog([row])[0]["images"][0]
        self.assertEqual(normalized["licenseUrl"], "https://creativecommons.org/licenses/by-sa/4.0/")
        self.assertEqual(normalized["originalLicenseUrl"], row["images"][0]["licenseUrl"])
        for name, url in [
            ("CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"),
            ("CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/"),
            ("CC BY 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"),
        ]:
            row = source()
            row["images"][0].update(licenseName=name, licenseUrl=url)
            with self.subTest(name=name), self.assertRaises(module.ImportFailure):
                module.normalize_catalog([row])
        row = source()
        row["images"][0].update(licenseName="Public domain",
            licenseUrl="https://commons.wikimedia.org/wiki/File:Phone.jpg#Licensing")
        self.assertIn("#Licensing", module.normalize_catalog([row])[0]["images"][0]["licenseUrl"])

    def test_verified_asset_cache_is_copied_without_any_network_or_reencoding(self):
        from PIL import Image
        import hashlib
        image = io.BytesIO()
        Image.new("RGB", (3, 2), "#eee").save(image, format="PNG")
        body = image.getvalue()
        parent = module.ROOT / "backend/.runtime"
        with tempfile.TemporaryDirectory(prefix="catalog-unit-", dir=parent) as directory:
            root = Path(directory).resolve()
            self.assertTrue(root.is_relative_to(parent.resolve()))
            asset = root / "backend/.runtime/public-catalog/assets/item.png"
            asset.parent.mkdir(parents=True)
            asset.write_bytes(body)
            row = source()
            row["images"][0].update(
                cachedPath=str(asset), sha256=hashlib.sha256(body).hexdigest(),
                mimeType="image/png", width=300, height=200,
                thumbnailWidth=3, thumbnailHeight=2,
                thumbUrl="https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Phone.png/960px-Phone.png")
            metadata = module.normalize_catalog([row])[0]["images"][0]
            opener = Mock()
            opener.open.side_effect = AssertionError("cached assets must not make network requests")
            result = module.download_image(metadata, opener, root)
            opener.open.assert_not_called()
            stored = root / "backend" / result["localUrl"].lstrip("/")
            self.assertEqual(stored.read_bytes(), body)
            self.assertEqual(result["sha256"], row["images"][0]["sha256"])
            self.assertIn(result["sha256"], stored.name)
            self.assertEqual(result["thumbUrl"], row["images"][0]["thumbUrl"])
            self.assertFalse(list(stored.parent.glob("*.part")))
            damaged = {**metadata, "sha256": "0" * 64}
            with self.assertRaisesRegex(module.ImportFailure, "hash"):
                module.download_image(damaged, opener, root)
            escaped = {**metadata, "cachedPath": str(stored)}
            with self.assertRaisesRegex(module.ImportFailure, "explicit public-catalog assets"):
                module.download_image(escaped, opener, root)

    def test_image_bytes_are_verified_without_reencoding(self):
        from PIL import Image
        image = io.BytesIO()
        Image.new("RGB", (2, 2), "#fff").save(image, format="PNG")
        data = image.getvalue()
        digest, extension = module.checked_image(data, "image/png")
        self.assertEqual(extension, ".png")
        import hashlib
        self.assertEqual(digest, hashlib.sha256(data).hexdigest())
        with self.assertRaises(module.ImportFailure):
            module.checked_image(data, "image/jpeg")
        with self.assertRaises(module.ImportFailure):
            module.checked_image(b"<html>not an image</html>", "text/html")
        with self.assertRaises(module.ImportFailure):
            module.checked_image(b"x" * (module.MAX_IMAGE_BYTES + 1), "image/png")


if __name__ == "__main__":
    unittest.main()

