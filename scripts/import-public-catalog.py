#!/usr/bin/env python3
"""Manual public-reference import. Dry-run is the default; --apply explicitly writes this fixture."""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import decimal
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from typing import Any
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BATCH_ID = "public-catalog-v1"
USERNAME = "public_catalog_test"
NICKNAME = "公开资料测试"
EMAIL = "public-catalog@example.invalid"
BIO = "公开资料测试账号，仅用于本地功能联调；批次 public-catalog-v1。"
MYSQL = Path("E:/mysql/mysql-9.4.0-winx64/bin/mysql.exe")
DATABASE = "campus_marketplace"
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_RECORDS = 30
IMAGE_HOSTS = frozenset({"upload.wikimedia.org", "thumb.wikimedia.org", "commons.wikimedia.org"})
SOURCE_HOSTS = IMAGE_HOSTS | frozenset({
    "openlibrary.org", "www.openlibrary.org", "wikidata.org", "www.wikidata.org",
    "en.wikipedia.org", "zh.wikipedia.org", "commons.m.wikimedia.org",
})
LICENSE_HOSTS = frozenset({
    "creativecommons.org", "www.creativecommons.org", "gnu.org", "www.gnu.org",
})
MIME_FORMATS = {
    "image/jpeg": "JPEG", "image/jpg": "JPEG", "image/png": "PNG",
    "image/webp": "WEBP", "image/gif": "GIF", "image/bmp": "BMP",
}
EXTENSIONS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "GIF": ".gif", "BMP": ".bmp"}
DEFAULT_TEST_PRICES = {
    "数码电子": "199.90", "图书教材": "29.90", "运动户外": "39.90",
    "服饰鞋包": "49.90", "美妆个护": "19.90", "生活用品": "29.90",
}
REQUIRED_COLUMNS = {
    "t_user": {"id", "username", "nickname", "password", "email", "bio", "campus_id",
               "created_at", "updated_at", "credit_score", "points", "status",
               "email_verified", "phone_verified", "two_factor_enabled", "deleted_at"},
    "t_goods": {"id", "title", "description", "price", "original_price", "condition",
                "category_id", "seller_id", "campus_id", "status", "view_count",
                "favorite_count", "stock", "sold_count", "images", "extra_attrs",
                "created_at", "updated_at", "deleted"},
    "t_category": {"id", "name", "enabled", "deleted"},
    "t_campus": {"id", "deleted"},
    "t_role": {"id", "name"},
    "t_user_role": {"user_id", "role_id"},
}


class ImportFailure(ValueError):
    pass


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def utf16_length(value: str) -> int:
    return len(value.encode("utf-16-le")) // 2


def text_field(value: Any, name: str, maximum: int = 5000) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ImportFailure(f"{name} must be a non-empty string")
    clean = value.strip()
    if len(clean) > maximum or any(ord(c) < 32 and c not in "\n\r\t" for c in clean):
        raise ImportFailure(f"{name} is too long or contains control characters")
    return clean


def trusted_url(value: Any, hosts: frozenset[str], name: str) -> str:
    url = text_field(value, name, 1500)
    try:
        parsed = urllib.parse.urlsplit(url)
        valid = (parsed.scheme == "https" and parsed.hostname in hosts
                 and parsed.port in (None, 443) and not parsed.username and not parsed.password
                 and not parsed.fragment and not re.search(r"[\s\\\x00-\x1f]", url))
    except ValueError:
        valid = False
    if not valid:
        raise ImportFailure(f"{name} must be an HTTPS URL on an allowed public source")
    return url


def normalized_license(name: str, value: Any) -> str:
    original = text_field(value, "license URL", 1500)
    parsed = urllib.parse.urlsplit(original)
    license_name = name.strip().lower()
    if any(token in license_name for token in ["noncommercial", "non-commercial", "-nc", " nc", "nd"]):
        raise ImportFailure("only public-domain, CC0, CC BY and CC BY-SA images are accepted")
    if parsed.hostname in {"creativecommons.org", "www.creativecommons.org"}:
        # Commons metadata can retain historic HTTP CC links; preserve that original in metadata.
        canonical = urllib.parse.urlunsplit(("https", parsed.netloc, parsed.path, parsed.query, parsed.fragment))
        trusted_url(canonical, LICENSE_HOSTS, "license URL")
        path = parsed.path.lower()
        if license_name.startswith("cc by-sa") and re.fullmatch(r"/licenses/by-sa/[1-4]\.[0-9]/?(?:deed\.[a-z-]+)?", path):
            return canonical
        if license_name.startswith("cc by ") and re.fullmatch(r"/licenses/by/[1-4]\.[0-9]/?(?:deed\.[a-z-]+)?", path):
            return canonical
        if license_name in {"cc0", "public domain"} and re.fullmatch(r"/publicdomain/(?:zero|mark)/1\.0/?(?:deed\.[a-z-]+)?", path):
            return canonical
    if license_name == "public domain" and parsed.hostname == "commons.wikimedia.org":
        base = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, parsed.query, ""))
        trusted_url(base, SOURCE_HOSTS, "public domain source")
        if parsed.path.startswith("/wiki/File:") and parsed.fragment.lower() == "licensing":
            return original
    raise ImportFailure("image license name and URL do not match an allowed reusable license")


def local_test_price(record: dict[str, Any], overrides: dict[str, Any]) -> str:
    value = overrides.get(record["key"], record.get("test_price",
                DEFAULT_TEST_PRICES.get(record["categoryName"], "19.90")))
    if isinstance(value, bool):
        raise ImportFailure("test_price must be a positive decimal with at most two decimals")
    try:
        price = decimal.Decimal(str(value))
        if not price.is_finite() or price < decimal.Decimal("0.01") or price > decimal.Decimal("99999999.99"):
            raise decimal.InvalidOperation()
        cents = price.quantize(decimal.Decimal("0.01"))
        if cents != price:
            raise decimal.InvalidOperation()
    except (decimal.DecimalException, ValueError):
        raise ImportFailure("test_price must be a positive decimal with at most two decimals") from None
    return format(cents, ".2f")


def listing_description(record: dict[str, Any]) -> str:
    header = (f"公开资料测试商品；¥{record['price']} 为本地测试标价，并非来源平台售价。"
              "图片来自公开资料，不代表本账号实拍或持有实物。\n")
    attribution = [f"资料来源：{record['sourceUrl']}"]
    for index, image in enumerate(record["images"][:2], 1):
        attribution.append(f"图片{index}来源：{image['sourcePage']}\n"
                           f"作者：{image['author']}\n许可：{image['licenseName']} {image['licenseUrl']}")
    footer = "\n\n" + "\n\n".join(attribution)
    budget = 2000 - utf16_length(header + footer + "\n\n")
    if budget < 10:
        raise ImportFailure(f"image attribution is too long for the listing: {record['key']}")
    description = record["description"]
    while utf16_length(description) > budget:
        description = description[:-1]
    return header + "\n" + description + footer


def normalize_catalog(data: Any, overrides: dict[str, Any] | None = None,
                      limit: int = MAX_RECORDS) -> list[dict[str, Any]]:
    if not 1 <= limit <= MAX_RECORDS:
        raise ImportFailure(f"limit must be between 1 and {MAX_RECORDS}")
    entries = data if isinstance(data, list) else data.get("items") if isinstance(data, dict) else None
    if not isinstance(entries, list) or not entries:
        raise ImportFailure("source catalog must be an array, or an object with a non-empty items array")
    if overrides is not None and not isinstance(overrides, dict):
        raise ImportFailure("price overrides must be a JSON object keyed by source key")
    seen, normalized = set(), []
    for source in entries:
        if not isinstance(source, dict):
            raise ImportFailure("each source item must be an object")
        key = text_field(source.get("key"), "source key", 200)
        if key in seen:
            raise ImportFailure(f"duplicate source key: {key}")
        seen.add(key)
        title = text_field(source.get("title"), "title", 500)
        full_title = "【测试】" + title
        if utf16_length(full_title) > 100:
            raise ImportFailure(f"title exceeds the existing 100-character limit: {key}")
        images = source.get("images")
        if not isinstance(images, list) or not images:
            raise ImportFailure(f"at least one attributed image is required: {key}")
        image_metadata = []
        for image in images:
            if not isinstance(image, dict):
                raise ImportFailure("each image must contain its source and attribution")
            license_name = text_field(image.get("licenseName"), "image license", 1000)
            image_item = {
                "url": trusted_url(image.get("url"), IMAGE_HOSTS, "image URL"),
                "sourcePage": trusted_url(image.get("sourcePage"), SOURCE_HOSTS, "image source page"),
                "author": text_field(image.get("author"), "image author", 8000),
                "licenseName": license_name,
                "licenseUrl": normalized_license(license_name, image.get("licenseUrl")),
            }
            if image_item["licenseUrl"] != image["licenseUrl"]:
                image_item["originalLicenseUrl"] = image["licenseUrl"]
            if image.get("thumbUrl"):
                image_item["thumbUrl"] = trusted_url(image["thumbUrl"], IMAGE_HOSTS, "thumbnail URL")
            for field in ["cachedPath", "fileTitle", "mimeType"]:
                if field in image:
                    image_item[field] = text_field(image[field], field, 1500)
            if "sha256" in image:
                if not isinstance(image["sha256"], str) or not re.fullmatch("[0-9a-fA-F]{64}", image["sha256"]):
                    raise ImportFailure("cached image sha256 is invalid")
                image_item["sha256"] = image["sha256"].lower()
            for field in ["width", "height", "thumbnailWidth", "thumbnailHeight"]:
                if field in image:
                    if isinstance(image[field], bool) or not isinstance(image[field], int) or not 1 <= image[field] <= 1_000_000:
                        raise ImportFailure("source image dimensions are invalid")
                    image_item[field] = image[field]
            if "modified" in image:
                image_item["modified"] = bool(image["modified"])
            image_metadata.append(image_item)
        record = {
            "key": key, "title": full_title, "sourceTitle": title,
            "categoryName": text_field(source.get("categoryName"), "category name", 50),
            "description": text_field(source.get("description"), "description", 10000),
            "sourceUrl": trusted_url(source.get("sourceUrl"), SOURCE_HOSTS, "source URL"),
            "images": image_metadata,
        }
        if "test_price" in source:
            record["test_price"] = source["test_price"]
        record["price"] = local_test_price(record, overrides or {})
        record["listingDescription"] = listing_description(record)
        normalized.append(record)
    return normalized[:limit]


def sql_text(value: str) -> str:
    """Hex literals avoid SQL mode, quote, newline and shell-escaping ambiguity."""
    return "CONVERT(X'" + value.encode("utf-8").hex() + "' USING utf8mb4)"


def source_predicate(key: str | None = None, alias: str = "g") -> str:
    batch = f"JSON_UNQUOTE(JSON_EXTRACT({alias}.extra_attrs,'$.import.batchId'))={sql_text(BATCH_ID)}"
    if key is None:
        return batch
    return batch + (f" AND CAST(JSON_UNQUOTE(JSON_EXTRACT({alias}.extra_attrs,'$.import.sourceKey')) AS BINARY)"
                    f"=CAST({sql_text(key)} AS BINARY)")


def identity_predicate(alias: str = "u") -> str:
    return " AND ".join(f"{alias}.{field}={sql_text(value)}" for field, value in
                       [("username", USERNAME), ("nickname", NICKNAME), ("email", EMAIL), ("bio", BIO)]
                       ) + f" AND {alias}.status='ACTIVE' AND {alias}.deleted_at IS NULL"


def read_json_file(path: Path, maximum: int = 2 * 1024 * 1024) -> Any:
    if not path.is_file() or path.stat().st_size > maximum:
        raise ImportFailure("JSON input is missing or exceeds the size limit")
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except (ValueError, UnicodeError):
        raise ImportFailure("JSON input is invalid") from None


def run_mysql(query: str, root: Path = ROOT) -> list[dict[str, Any]]:
    if not MYSQL.is_file():
        raise ImportFailure("the project's MySQL client was not found")
    credentials = read_json_file(root / "backend/.runtime/mysql/credentials.json", 16384)
    password = credentials.get("appPassword")
    if credentials.get("port") != 3307 or not isinstance(password, str) or not password:
        raise ImportFailure("project MySQL credentials do not match the fixed local instance")
    environment = os.environ.copy()
    environment["MYSQL_PWD"] = password
    arguments = [str(MYSQL), "--protocol=TCP", "--host=127.0.0.1", "--port=3307",
                 "--user=campus_app", "--default-character-set=utf8mb4",
                 "--batch", "--raw", "--skip-column-names", "--silent", DATABASE]
    try:
        process = subprocess.run(arguments, input=query, text=True, encoding="utf-8",
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                 env=environment, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        raise ImportFailure("local MySQL command did not complete") from None
    finally:
        environment.pop("MYSQL_PWD", None)
    if process.returncode != 0:
        detail = process.stderr.strip().splitlines()[-1:] or ["database rejected the request"]
        raise ImportFailure("MySQL failed: " + detail[0].replace(password, "[REDACTED]")[:300])
    result = []
    for line in process.stdout.splitlines():
        if line.strip():
            try:
                row = json.loads(line)
            except ValueError:
                raise ImportFailure("unexpected MySQL response; no credentials were printed") from None
            if not isinstance(row, dict):
                raise ImportFailure("unexpected MySQL response")
            result.append(row)
    return result


def preflight(root: Path = ROOT) -> dict[str, Any]:
    names = ",".join(sql_text(name) for name in REQUIRED_COLUMNS)
    query = f"""
SELECT JSON_OBJECT('kind','connection','database',DATABASE(),'port',@@port);
SELECT JSON_OBJECT('kind','column','table',TABLE_NAME,'name',COLUMN_NAME)
 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ({names});
SELECT JSON_OBJECT('kind','category','id',id,'name',name)
 FROM t_category WHERE deleted=0 AND enabled=1;
SELECT JSON_OBJECT('kind','fixtureSource','id',u.id,'campusId',u.campus_id,
 'hashReady',(LEFT(u.password,4) IN ('$2a$','$2b$','$2y$') AND LENGTH(u.password)=60))
 FROM t_user u JOIN t_campus c ON c.id=u.campus_id AND c.deleted=0
 WHERE u.username='student5' AND u.status='ACTIVE' AND u.deleted_at IS NULL;
SELECT JSON_OBJECT('kind','account','id',u.id,'matchesFixture',({identity_predicate()}),
 'campusId',u.campus_id) FROM t_user u WHERE u.username={sql_text(USERNAME)};
SELECT JSON_OBJECT('kind','role','id',id,'name',name) FROM t_role
 WHERE name IN ('ROLE_USER','ROLE_STUDENT');
SELECT JSON_OBJECT('kind','existing','id',g.id,'sellerId',g.seller_id,'key',
 JSON_UNQUOTE(JSON_EXTRACT(g.extra_attrs,'$.import.sourceKey')),'deleted',g.deleted+0)
 FROM t_goods g WHERE {source_predicate()};
"""
    rows = run_mysql(query, root)
    grouped: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for row in rows:
        grouped[row["kind"]].append(row)
    connection = grouped["connection"]
    if len(connection) != 1 or connection[0]["database"] != DATABASE or connection[0]["port"] != 3307:
        raise ImportFailure("refusing to use a database outside the fixed local test instance")
    actual: dict[str, set[str]] = collections.defaultdict(set)
    for row in grouped["column"]:
        actual[row["table"]].add(row["name"])
    for table, required in REQUIRED_COLUMNS.items():
        if required - actual[table]:
            raise ImportFailure(f"existing schema is missing required columns in {table}")
    if len(grouped["fixtureSource"]) != 1 or not grouped["fixtureSource"][0]["hashReady"]:
        raise ImportFailure("active student5 fixture with a campus and stored BCrypt is required")
    accounts = grouped["account"]
    if len(accounts) > 1 or any(not row["matchesFixture"] for row in accounts):
        raise ImportFailure("public_catalog_test exists but is not this exact active fixture; no records changed")
    if accounts and accounts[0]["campusId"] != grouped["fixtureSource"][0]["campusId"]:
        raise ImportFailure("the existing import fixture campus changed; refusing to overwrite it")
    if not grouped["role"]:
        raise ImportFailure("neither existing USER nor STUDENT role was found")
    existing = {}
    for row in grouped["existing"]:
        if not isinstance(row["key"], str) or not row["key"]:
            raise ImportFailure("existing import metadata has no source key")
        if row["key"] in existing:
            raise ImportFailure("existing import source key is duplicated; refusing to overwrite")
        if not accounts or row["sellerId"] != accounts[0]["id"]:
            raise ImportFailure("an import key belongs to another account; refusing to overwrite")
        existing[row["key"]] = row
    return {"categories": {row["name"]: row["id"] for row in grouped["category"]},
            "existing": existing, "account": accounts[0] if accounts else None,
            "campusId": grouped["fixtureSource"][0]["campusId"]}


class PublicImageRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        trusted_url(newurl, IMAGE_HOSTS, "image redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def public_image_opener():
    registry = getattr(urllib.request, "getproxies_registry", None)
    proxies = registry() if registry else urllib.request.getproxies()
    return urllib.request.build_opener(urllib.request.ProxyHandler(proxies), PublicImageRedirect())


def checked_image(data: bytes, content_type: str) -> tuple[str, str]:
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ImportFailure("image is empty or exceeds 4 MiB")
    declared = MIME_FORMATS.get(content_type.split(";", 1)[0].lower().strip())
    if declared is None:
        raise ImportFailure("image response has an unsupported MIME type")
    try:
        from PIL import Image, UnidentifiedImageError
    except ImportError:
        raise ImportFailure("Pillow is required; use the existing knowledge-runtime Python") from None
    try:
        with Image.open(io.BytesIO(data)) as image:
            image_format = image.format
            width, height = image.size
            if width < 1 or height < 1 or width * height > 20_000_000:
                raise ImportFailure("image dimensions exceed the import limit")
            if image_format != declared or image_format not in EXTENSIONS:
                raise ImportFailure("image bytes do not match the declared MIME type")
            image.verify()
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
        raise ImportFailure("image bytes did not pass Pillow verification") from None
    return hashlib.sha256(data).hexdigest(), EXTENSIONS[image_format]


def download_image(metadata: dict[str, Any], opener, root: Path = ROOT) -> dict[str, Any]:
    if metadata.get("cachedPath"):
        assets = (root / "backend/.runtime/public-catalog/assets").resolve()
        cached = Path(metadata["cachedPath"])
        if not cached.is_absolute():
            cached = root / cached
        cached = cached.resolve()
        if not cached.is_relative_to(assets) or not cached.is_file():
            raise ImportFailure("cached image must exist within the explicit public-catalog assets directory")
        if cached.stat().st_size > MAX_IMAGE_BYTES:
            raise ImportFailure("cached image exceeds 4 MiB")
        data = cached.read_bytes()
        content_type = metadata.get("mimeType", "")
        digest, extension = checked_image(data, content_type)
        if not metadata.get("sha256") or digest != metadata["sha256"].lower():
            raise ImportFailure("cached image hash does not match source metadata")
    else:
        url = trusted_url(metadata.get("thumbUrl") or metadata["url"], IMAGE_HOSTS, "image URL")
        request = urllib.request.Request(url, headers={
            "User-Agent": "CampusPublicCatalogTest/1.0 (manual local development; public attributed media)",
            "Accept": "image/*",
        })
        try:
            with opener.open(request, timeout=40) as response:
                trusted_url(response.geturl(), IMAGE_HOSTS, "final image URL")
                data = response.read(MAX_IMAGE_BYTES + 1)
                content_type = response.headers.get("Content-Type", "")
        except (OSError, urllib.error.URLError):
            raise ImportFailure("a public image download failed; source URLs remain in the catalog") from None
        digest, extension = checked_image(data, content_type)
    directory = root / "backend/uploads/goods/public-catalog"
    directory.mkdir(parents=True, exist_ok=True)
    if not directory.resolve().is_relative_to((root / "backend/uploads").resolve()):
        raise ImportFailure("image output directory escapes the project upload directory")
    target, temporary = directory / (digest + extension), None
    try:
        if target.is_file():
            if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                raise ImportFailure("an existing content-addressed image has unexpected bytes")
        else:
            descriptor, name = tempfile.mkstemp(prefix=".public-catalog-", suffix=".part", dir=directory)
            temporary = Path(name)
            with os.fdopen(descriptor, "wb") as output:
                output.write(data)
                output.flush()
                os.fsync(output.fileno())
            checked_image(temporary.read_bytes(), content_type)
            os.replace(temporary, target)
            temporary = None
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return {**metadata, "localUrl": "/uploads/goods/public-catalog/" + target.name,
            "sha256": digest, "bytes": len(data), "mimeType": content_type.split(";", 1)[0]}


def import_metadata(record: dict[str, Any], images: list[dict[str, Any]],
                    imported_at: str) -> dict[str, Any]:
    return {"import": {
        "kind": "PUBLIC_REFERENCE", "batchId": BATCH_ID, "sourceKey": record["key"],
        "sourceTitle": record["sourceTitle"], "sourceUrl": record["sourceUrl"],
        "sourceCategory": record["categoryName"], "sourceDescription": record["description"],
        "priceKind": "LOCAL_TEST", "testPrice": record["price"],
        "sourceImages": record["images"], "images": images, "importedAt": imported_at,
    }}


def build_import_sql(prepared: list[dict[str, Any]]) -> str:
    if not prepared or len(prepared) > MAX_RECORDS:
        raise ImportFailure("apply requires between one and thirty prepared records")
    category_ids = sorted({int(record["categoryId"]) for record in prepared})
    if any(value < 1 for value in category_ids):
        raise ImportFailure("category IDs must be positive")
    category_csv = ",".join(map(str, category_ids))
    statements = [f"""
SET @catalog_lock=GET_LOCK('campus-public-catalog-v1',15);
START TRANSACTION;
SET @existing_fixture=NULL;
SELECT id INTO @existing_fixture FROM t_user
 WHERE username={sql_text(USERNAME)} FOR UPDATE;
SET @catalog_allowed=(@catalog_lock=1)
 AND EXISTS(SELECT 1 FROM t_user s JOIN t_campus c ON c.id=s.campus_id AND c.deleted=0
  WHERE s.username='student5' AND s.status='ACTIVE' AND s.deleted_at IS NULL
  AND LEFT(s.password,4) IN ('$2a$','$2b$','$2y$') AND LENGTH(s.password)=60)
 AND (@existing_fixture IS NULL OR EXISTS(SELECT 1 FROM t_user u,t_user s
  WHERE u.id=@existing_fixture AND {identity_predicate()}
  AND s.username='student5' AND u.campus_id=s.campus_id))
 AND (SELECT COUNT(*) FROM t_category
      WHERE id IN ({category_csv}) AND deleted=0 AND enabled=1)={len(category_ids)}
 AND NOT EXISTS(SELECT 1 FROM t_goods g WHERE {source_predicate()}
      AND (@existing_fixture IS NULL OR g.seller_id<>@existing_fixture));
INSERT INTO t_user(username,nickname,email,bio,password,campus_id,status,points,credit_score,
 email_verified,phone_verified,two_factor_enabled,created_at,updated_at)
 SELECT {sql_text(USERNAME)},{sql_text(NICKNAME)},{sql_text(EMAIL)},{sql_text(BIO)},
 s.password,s.campus_id,'ACTIVE',0,50,0,0,0,NOW(6),NOW(6)
 FROM t_user s WHERE s.username='student5' AND @catalog_allowed AND @existing_fixture IS NULL;
SET @catalog_user=(SELECT id FROM t_user WHERE username={sql_text(USERNAME)});
INSERT INTO t_user_role(user_id,role_id)
 SELECT @catalog_user,r.id FROM t_role r
 WHERE @catalog_allowed AND @catalog_user IS NOT NULL
 AND r.name IN ('ROLE_USER','ROLE_STUDENT')
 AND NOT EXISTS(SELECT 1 FROM t_user_role ur WHERE ur.user_id=@catalog_user AND ur.role_id=r.id);
SET @catalog_inserted=0;
"""]
    seen = set()
    for record in prepared:
        if record["key"] in seen:
            raise ImportFailure("prepared source keys are duplicated")
        seen.add(record["key"])
        images = [image["localUrl"] for image in record["downloadedImages"]]
        if not images or len(images) > 2:
            raise ImportFailure("one or two verified local images are required")
        extra = json.dumps(record["extraAttrs"], ensure_ascii=False, separators=(",", ":"))
        image_json = json.dumps(images, ensure_ascii=False, separators=(",", ":"))
        statements.append(f"""
INSERT INTO t_goods(title,description,price,original_price,{chr(96)}condition{chr(96)},category_id,seller_id,
 campus_id,status,view_count,favorite_count,sold_count,stock,images,extra_attrs,
 created_at,updated_at,deleted)
 SELECT {sql_text(record['title'])},{sql_text(record['listingDescription'])},
 {local_test_price(record, {record['key']: record['price']})},NULL,NULL,{int(record['categoryId'])},
 @catalog_user,u.campus_id,'APPROVED',0,0,0,1,
 CAST({sql_text(image_json)} AS JSON),CAST({sql_text(extra)} AS JSON),NOW(6),NOW(6),0
 FROM t_user u WHERE u.id=@catalog_user AND @catalog_allowed
 AND NOT EXISTS(SELECT 1 FROM t_goods g WHERE {source_predicate(record['key'])});
SET @catalog_inserted=@catalog_inserted+ROW_COUNT();
""")
    statements.append(f"""
COMMIT;
SELECT JSON_OBJECT('kind','result','allowed',@catalog_allowed,'inserted',@catalog_inserted,
 'accountId',@catalog_user,'batchId',{sql_text(BATCH_ID)});
SELECT JSON_OBJECT('kind','goods','goodsId',g.id,'sourceKey',
 JSON_UNQUOTE(JSON_EXTRACT(g.extra_attrs,'$.import.sourceKey')),
 'title',g.title,'price',CAST(g.price AS CHAR),'status',g.status,'sellerId',g.seller_id,
 'images',g.images,'import',JSON_EXTRACT(g.extra_attrs,'$.import'))
 FROM t_goods g WHERE {source_predicate()} AND g.seller_id=@catalog_user ORDER BY g.id;
DO RELEASE_LOCK('campus-public-catalog-v1');
""")
    return "\n".join(statements)


def write_manifest(path: Path, manifest: dict[str, Any]) -> None:
    serialized = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    json.loads(serialized)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    temporary = Path(name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            output.write(serialized)
        json.loads(temporary.read_text(encoding="utf-8"))
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="download images and insert new fixture records")
    mode.add_argument("--dry-run", action="store_true", help="read-only preflight; this is the default")
    parser.add_argument("--source", type=Path, default=ROOT / "backend/.runtime/public-catalog/source-catalog.json")
    parser.add_argument("--prices", type=Path, help="optional JSON object: source key -> local test price")
    parser.add_argument("--limit", type=int, default=MAX_RECORDS)
    arguments = parser.parse_args(argv)
    records = normalize_catalog(read_json_file(arguments.source),
                                read_json_file(arguments.prices) if arguments.prices else {}, arguments.limit)
    state = preflight()
    for record in records:
        if record["categoryName"] not in state["categories"]:
            raise ImportFailure(f"category is not active in the real database: {record['categoryName']}")
        record["categoryId"] = state["categories"][record["categoryName"]]
    new_records = [record for record in records if record["key"] not in state["existing"]]
    summary = {
        "mode": "APPLY" if arguments.apply else "DRY_RUN", "batchId": BATCH_ID,
        "selected": len(records), "alreadyImported": len(records) - len(new_records),
        "plannedNewGoods": len(new_records),
        "categories": dict(collections.Counter(record["categoryName"] for record in records)),
        "priceKind": "LOCAL_TEST", "database": DATABASE, "writesOrdersReviewsOrCredit": False,
    }
    if not arguments.apply:
        print(json.dumps(summary, ensure_ascii=False))
        return 0
    imported_at, prepared, image_cache = utc_now(), [], {}
    opener = public_image_opener()
    for record in new_records:
        downloaded = []
        for metadata in record["images"][:2]:
            url = metadata["url"]
            if url not in image_cache:
                image_cache[url] = download_image(metadata, opener)
            downloaded.append({**image_cache[url], **metadata})
        prepared.append({**record, "downloadedImages": downloaded,
                         "extraAttrs": import_metadata(record, downloaded, imported_at)})
    # Rebuild the manifest from database provenance, even if the old manifest is absent.
    if prepared:
        applied = run_mysql(build_import_sql(prepared))
        result = next((row for row in applied if row.get("kind") == "result"), None)
        if not result or not result["allowed"]:
            raise ImportFailure("fixture/schema changed during preparation; no import was applied")
        rows = [row for row in applied if row.get("kind") == "goods"]
        inserted, account_id = result["inserted"], result["accountId"]
    else:
        rows = run_mysql(f"""
SELECT JSON_OBJECT('kind','goods','goodsId',g.id,'sourceKey',
 JSON_UNQUOTE(JSON_EXTRACT(g.extra_attrs,'$.import.sourceKey')),
 'title',g.title,'price',CAST(g.price AS CHAR),'status',g.status,'sellerId',g.seller_id,
 'images',g.images,'import',JSON_EXTRACT(g.extra_attrs,'$.import'))
 FROM t_goods g WHERE {source_predicate()} ORDER BY g.id;
""")
        inserted = 0
        account_id = state["account"]["id"] if state["account"] else None
    if not {record["key"] for record in records}.issubset({row["sourceKey"] for row in rows}):
        raise ImportFailure("not all selected source keys were verified after import")
    manifest = {
        "schemaVersion": 1, "batchId": BATCH_ID, "appliedAt": imported_at,
        "account": {"id": account_id, "username": USERNAME, "nickname": NICKNAME},
        "sourceCatalog": str(arguments.source.resolve()),
        "sourceCatalogSha256": hashlib.sha256(arguments.source.read_bytes()).hexdigest(),
        "priceKind": "LOCAL_TEST", "records": rows,
    }
    write_manifest(ROOT / "backend/.runtime/public-catalog/import-manifest.json", manifest)
    summary.update({"inserted": inserted, "batchGoods": len(rows), "accountId": account_id,
                    "manifest": "backend/.runtime/public-catalog/import-manifest.json"})
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")
    try:
        raise SystemExit(main())
    except ImportFailure as failure:
        print(f"Import stopped: {failure}", file=sys.stderr)
        raise SystemExit(1)

