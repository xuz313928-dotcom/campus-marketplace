#!/usr/bin/env python3
"""Download real Olist orders and distil an offline delivery teacher into a small tree.

External delivery research only: this never imports trades, reviews, or risk labels.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import heapq
import json
import math
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / "cloudflare/.runtime/external-olist"
SOURCE_TYPE = "EXTERNAL_OLIST_DELIVERY_V1"
LANDING = "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
METADATA = "https://www.kaggle.com/api/v1/datasets/view/olistbr/brazilian-ecommerce"
LICENSE = "CC BY-NC-SA 4.0"
FEATURES = ["orderValue", "freightValue", "itemCount", "estimatedDays", "purchaseHour",
            "purchaseWeekday", "sellerCompletedCount", "sellerLateRate",
            "sellerMeanDeliveryDays", "sellerMeanDelayDays", "sellerCompleted30d", "sellerLateRate30d"]
FILES = {"orders": "olist_orders_dataset.csv", "items": "olist_order_items_dataset.csv"}
PHYSICAL_FILES = {"products": "olist_products_dataset.csv", "customers": "olist_customers_dataset.csv",
                  "sellers": "olist_sellers_dataset.csv", "geolocation": "olist_geolocation_dataset.csv"}
PHYSICAL_FEATURES = ["totalWeightKg", "totalVolumeLiters", "maxDimensionCm", "sameState", "distanceKm"]
TEACHER_FEATURES = FEATURES + PHYSICAL_FEATURES
SEED = 20261204
STUDENT_FEATURE_INDICES = list(range(2, len(TEACHER_FEATURES)))
STUDENT_FEATURES = [TEACHER_FEATURES[index] for index in STUDENT_FEATURE_INDICES]
V2_ARCHITECTURES = [(2, 96), (2, 128), (3, 96), (3, 128)]
V2_PROTOCOL_VERSION = "OLIST_DISTILLATION_V2_FROZEN_3_PHYSICAL"
FROZEN_VALIDATION_START = "2018-03-02T17:00:47"
FROZEN_TEST_START = "2018-05-25T22:00:21"


def utcnow():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def digest(path):
    result = hashlib.sha256()
    with Path(path).open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def atomic_json(path, value, compact=False):
    """Validate the complete JSON before an atomic replacement, keeping one artifact."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(value, ensure_ascii=True, allow_nan=False,
                         **({"separators": (",", ":")} if compact else {"indent": 2})).encode("utf-8")
    json.loads(content)
    handle, temporary = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(handle, "wb") as target:
            target.write(content)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def download_sources(runtime, physical=False):
    raw = runtime / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    session.headers.update({"User-Agent": "CampusExternalDeliveryResearch/1.0", "Accept-Encoding": "identity"})
    metadata_path = raw / "source-metadata.json"
    if metadata_path.exists():
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    else:
        response = session.get(METADATA, timeout=(20, 60))
        response.raise_for_status()
        metadata = response.json()
        if metadata.get("licenseName") != LICENSE:
            raise ValueError("Source license changed or could not be verified")
        atomic_json(metadata_path, metadata)
    if metadata.get("licenseName") != LICENSE:
        raise ValueError("Cached source metadata has an unexpected license")
    sources, paths = [], {}
    for key, name in {**FILES, **(PHYSICAL_FILES if physical else {})}.items():
        path = raw / name
        proof = raw / (name + ".source.json")
        url = "https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce/" + name + "?raw=true"
        if path.exists():
            if not proof.exists():
                raise ValueError("Raw cache lacks provenance: " + str(path))
            source = json.loads(proof.read_text(encoding="utf-8"))
            if source.get("sha256") != digest(path) or source.get("url") != url:
                raise ValueError("Raw cache checksum or source URL mismatch: " + name)
        else:
            print("Downloading " + name, flush=True)
            response = session.get(url, stream=True, timeout=(20, 120))
            response.raise_for_status()
            if response.status_code != 200:
                raise ValueError("Full CSV download required; partial responses are rejected")
            temporary = path.with_suffix(path.suffix + ".tmp")
            with temporary.open("wb") as target:
                for block in response.iter_content(1024 * 1024):
                    target.write(block)
            with temporary.open("rb") as incoming:
                header = incoming.readline(2000)
            if not header.startswith(b'"') or b'<' in header:
                raise ValueError("Unexpected CSV header instead of original Olist data")
            first_column = pd.read_csv(temporary, nrows=0).columns[0]
            frame = pd.read_csv(temporary, usecols=[first_column], dtype="string")
            source = {"name": name, "url": url, "landingUrl": LANDING, "license": LICENSE,
                      "sha256": digest(temporary), "bytes": temporary.stat().st_size,
                      "rows": len(frame), "fetchedAt": utcnow()}
            os.replace(temporary, path)
            atomic_json(proof, source)
        paths[key] = path
        sources.append(source)
    return paths, {"sources": sources, "metadataUrl": METADATA,
                   "metadataSha256": digest(metadata_path), "attribution": "Olist, Brazilian E-Commerce Public Dataset by Olist, Kaggle",
                   "licenseUrl": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
                   "sourceVersionReported": metadata.get("currentVersionNumber"),
                   "sourceLastUpdated": metadata.get("lastUpdated")}


def prepare_orders(orders, items):
    """One sample per delivered, single-seller order; observed labels stay separate."""
    orders, items = orders.copy(), items.copy()
    if orders["order_id"].isna().any() or orders["order_id"].duplicated().any():
        raise ValueError("Orders must have non-null unique original order IDs")
    if items.duplicated(["order_id", "order_item_id"]).any():
        raise ValueError("Duplicate original order-item keys are ambiguous")
    for field in ["price", "freight_value"]:
        items[field] = pd.to_numeric(items[field], errors="coerce")
    items["validAmounts"] = (np.isfinite(items["price"]) & np.isfinite(items["freight_value"])
                              & (items["price"] >= 0) & (items["freight_value"] >= 0))
    items["validSeller"] = items["seller_id"].notna() & items["seller_id"].astype("string").str.len().gt(0)
    grouped = items.groupby("order_id", sort=False).agg(
        sellerCount=("seller_id", "nunique"), sellerId=("seller_id", "first"),
        orderValue=("price", "sum"), freightValue=("freight_value", "sum"),
        itemCount=("order_item_id", "size"), validAmounts=("validAmounts", "all"), validSeller=("validSeller", "all"))
    merged = orders.merge(grouped, left_on="order_id", right_index=True, how="left", validate="one_to_one")
    raw_count = len(merged)
    remaining = merged
    excluded = {}
    def keep(mask, reason):
        nonlocal remaining
        mask = mask.fillna(False)
        excluded[reason] = int((~mask).sum())
        remaining = remaining.loc[mask].copy()
    keep(remaining["order_status"].eq("delivered"), "notDelivered")
    keep(remaining["itemCount"].notna(), "missingItems")
    keep(remaining["sellerCount"].eq(1) & remaining["validSeller"].eq(True), "notSingleSeller")
    keep(remaining["validAmounts"].eq(True), "invalidItemAmounts")
    for field in ["order_purchase_timestamp", "order_delivered_customer_date", "order_estimated_delivery_date"]:
        remaining[field] = pd.to_datetime(remaining[field], errors="coerce", format="mixed")
    valid_time = remaining[["order_purchase_timestamp", "order_delivered_customer_date", "order_estimated_delivery_date"]].notna().all(axis=1)
    valid_time &= remaining["order_delivered_customer_date"].ge(remaining["order_purchase_timestamp"])
    valid_time &= remaining["order_estimated_delivery_date"].ge(remaining["order_purchase_timestamp"])
    keep(valid_time, "missingOrInvalidTimes")
    remaining = remaining.sort_values(["order_purchase_timestamp", "order_id"]).reset_index(drop=True)
    remaining["label"] = (remaining["order_delivered_customer_date"] > remaining["order_estimated_delivery_date"]).astype(int)
    if len(remaining) + sum(excluded.values()) != raw_count:
        raise AssertionError("Filter counts must account for every raw order")
    return remaining, excluded


def causal_features(orders):
    """Release each historical result only strictly after its actual delivery time."""
    ready = []
    history = collections.defaultdict(lambda: {"count": 0, "late": 0, "days": 0.0, "delay": 0.0, "recent": collections.deque()})
    vectors = []
    for index, row in enumerate(orders.to_dict("records")):
        purchase = row["order_purchase_timestamp"]
        while ready and ready[0][0] < purchase:
            delivered, _, seller, label, duration, delay = heapq.heappop(ready)
            state = history[seller]
            state["count"] += 1
            state["late"] += label
            state["days"] += duration
            state["delay"] += delay
            state["recent"].append((delivered, label))
        state = history[row["sellerId"]]
        cutoff = purchase - pd.Timedelta(days=30)
        while state["recent"] and state["recent"][0][0] < cutoff:
            state["recent"].popleft()
        count = state["count"]
        recent_count = len(state["recent"])
        vectors.append([float(row["orderValue"]), float(row["freightValue"]), float(row["itemCount"]),
                        (row["order_estimated_delivery_date"] - purchase).total_seconds() / 86400,
                        float(purchase.hour), float(purchase.dayofweek), float(count),
                        (state["late"] + 1) / (count + 2), state["days"] / count if count else 0,
                        state["delay"] / count if count else 0, float(recent_count),
                        (sum(label for _, label in state["recent"]) + 1) / (recent_count + 2)])
        delivered = row["order_delivered_customer_date"]
        duration = (delivered - purchase).total_seconds() / 86400
        delay = (delivered - row["order_estimated_delivery_date"]).total_seconds() / 86400
        heapq.heappush(ready, (delivered, index, row["sellerId"], row["label"], duration, delay))
    result = np.asarray(vectors, dtype=float)
    if result.shape != (len(orders), len(FEATURES)) or not np.isfinite(result).all():
        raise ValueError("Invalid causal feature matrix")
    return result


def haversine_km(lat1, lng1, lat2, lng2):
    lat1, lng1, lat2, lng2 = map(np.radians, [lat1, lng1, lat2, lng2])
    value = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lng2 - lng1) / 2) ** 2
    return 6371.0088 * 2 * np.arcsin(np.sqrt(np.clip(value, 0, 1)))


def add_physical_features(orders, base_features, items, products, customers, sellers, geolocation):
    """Join label-free listing/geography fields AFTER original causal histories exist."""
    products, customers, sellers, geo = products.copy(), customers.copy(), sellers.copy(), geolocation.copy()
    for frame, key in [(products, "product_id"), (customers, "customer_id"), (sellers, "seller_id")]:
        if frame[key].isna().any() or frame[key].duplicated().any():
            raise ValueError("Physical reference keys must be unique and present: " + key)
    measurements = ["product_weight_g", "product_length_cm", "product_height_cm", "product_width_cm"]
    for name in measurements:
        products[name] = pd.to_numeric(products[name], errors="coerce")
    products["validPhysical"] = np.isfinite(products[measurements]).all(axis=1) & (products[measurements] > 0).all(axis=1)
    products["totalWeightKg"] = products["product_weight_g"] / 1000
    products["totalVolumeLiters"] = products["product_length_cm"] * products["product_height_cm"] * products["product_width_cm"] / 1000
    products["maxDimensionCm"] = products[measurements[1:]].max(axis=1)
    joined = items[["order_id", "product_id"]].merge(products[["product_id", "validPhysical"] + PHYSICAL_FEATURES[:3]], on="product_id", how="left", validate="many_to_one")
    joined["validPhysical"] = joined["validPhysical"].eq(True)
    physical = joined.groupby("order_id").agg(validPhysical=("validPhysical", "all"),
        totalWeightKg=("totalWeightKg", "sum"), totalVolumeLiters=("totalVolumeLiters", "sum"), maxDimensionCm=("maxDimensionCm", "max"))
    enriched = orders.merge(physical, left_on="order_id", right_index=True, how="left", validate="one_to_one")
    enriched = enriched.merge(customers[["customer_id", "customer_zip_code_prefix", "customer_state"]], on="customer_id", how="left", validate="many_to_one")
    enriched = enriched.merge(sellers[["seller_id", "seller_zip_code_prefix", "seller_state"]], left_on="sellerId", right_on="seller_id", how="left", validate="many_to_one")
    for name in ["geolocation_lat", "geolocation_lng"]:
        geo[name] = pd.to_numeric(geo[name], errors="coerce")
    valid_geo = np.isfinite(geo[["geolocation_lat", "geolocation_lng"]]).all(axis=1) & geo["geolocation_lat"].between(-90, 90) & geo["geolocation_lng"].between(-180, 180)
    geo = geo.loc[valid_geo].copy()
    geo["zip"] = geo["geolocation_zip_code_prefix"].astype("string").str.zfill(5)
    centroids = geo.groupby("zip")[["geolocation_lat", "geolocation_lng"]].mean()
    for prefix in ["customer", "seller"]:
        key = prefix + "_zip_code_prefix"
        enriched[key] = enriched[key].astype("string").str.zfill(5)
        enriched = enriched.merge(centroids.rename(columns={"geolocation_lat": prefix + "Lat", "geolocation_lng": prefix + "Lng"}), left_on=key, right_index=True, how="left", validate="many_to_one")
    valid_products = enriched["validPhysical"].eq(True)
    valid_locations = np.isfinite(enriched[["customerLat", "customerLng", "sellerLat", "sellerLng"]]).all(axis=1)
    valid_states = enriched["customer_state"].notna() & enriched["seller_state"].notna()
    keep = valid_products & valid_locations & valid_states
    excluded = {"missingOrInvalidProductMeasurements": int((~valid_products).sum()),
        "missingPostalCoordinates": int((valid_products & ~valid_locations).sum()),
        "missingState": int((valid_products & valid_locations & ~valid_states).sum())}
    enriched["sameState"] = enriched["customer_state"].eq(enriched["seller_state"]).astype(float)
    enriched["distanceKm"] = haversine_km(enriched["sellerLat"], enriched["sellerLng"], enriched["customerLat"], enriched["customerLng"])
    additional = enriched.loc[keep, PHYSICAL_FEATURES].to_numpy(dtype=float)
    if not np.isfinite(additional).all():
        raise ValueError("Incomplete physical predictors cannot be imputed")
    result = np.column_stack([base_features[keep.to_numpy()], additional])
    return enriched.loc[keep].reset_index(drop=True), result, excluded


def temporal_splits(orders, fixed_boundaries=None):
    if len(orders) < 100:
        raise ValueError("At least 100 eligible observed orders required")
    purchase, delivered = orders["order_purchase_timestamp"], orders["order_delivered_customer_date"]
    validation_start = pd.Timestamp(fixed_boundaries[0]) if fixed_boundaries else purchase.iloc[int(len(orders) * .6)]
    test_start = pd.Timestamp(fixed_boundaries[1]) if fixed_boundaries else purchase.iloc[int(len(orders) * .8)]
    if validation_start >= test_start:
        raise ValueError("Distinct chronological boundaries required")
    before_validation, before_test = purchase < validation_start, purchase < test_start
    raw_train = before_validation
    raw_validation = (~before_validation) & before_test
    partitions = {"train": raw_train & (delivered < validation_start),
                  "validation": raw_validation & (delivered < test_start), "test": ~before_test}
    summary = {}
    for name, mask in partitions.items():
        part = orders.loc[mask]
        if len(part) < 20 or set(part["label"]) != {0, 1}:
            raise ValueError("Each temporal partition needs >=20 observations and both outcome classes")
        label_cutoff = validation_start if name == "train" else test_start if name == "validation" else None
        summary[name] = {"samples": len(part), "positives": int(part["label"].sum()),
                         "negatives": int((part["label"] == 0).sum()),
                         "start": part["order_purchase_timestamp"].min().isoformat(),
                         "end": part["order_purchase_timestamp"].max().isoformat(),
                         "labelCutoff": label_cutoff.isoformat() if label_cutoff is not None else None}
    dropped = {"trainLabelsNotAvailableBeforeValidation": int((raw_train & ~(delivered < validation_start)).sum()),
               "validationLabelsNotAvailableBeforeTest": int((raw_validation & ~(delivered < test_start)).sum())}
    return {name: np.flatnonzero(mask.to_numpy()) for name, mask in partitions.items()}, summary, dropped


def choose_threshold(labels, probabilities):
    from sklearn.metrics import f1_score
    grid = np.linspace(.01, .99, 99)
    # Validation only; ties choose fewer false alarms and then a higher threshold.
    return float(max(grid, key=lambda threshold: (
        f1_score(labels, probabilities >= threshold, zero_division=0),
        -np.sum((probabilities >= threshold) & (labels == 0)), threshold)))


def metrics(labels, probabilities, threshold):
    from sklearn.metrics import (average_precision_score, brier_score_loss, confusion_matrix,
                                 f1_score, log_loss, precision_score, recall_score, roc_auc_score)
    p = np.clip(np.asarray(probabilities, dtype=float), 0, 1)
    predicted = p >= threshold if threshold < 1 else np.zeros(len(p), dtype=bool)
    tn, fp, fn, tp = confusion_matrix(labels, predicted, labels=[0, 1]).ravel()
    return {"precision": float(precision_score(labels, predicted, zero_division=0)),
            "recall": float(recall_score(labels, predicted, zero_division=0)),
            "f1": float(f1_score(labels, predicted, zero_division=0)),
            "falsePositiveRate": float(fp / (fp + tn)) if fp + tn else 0.,
            "rocAuc": float(roc_auc_score(labels, p)), "prAuc": float(average_precision_score(labels, p)),
            "brier": float(brier_score_loss(labels, p)), "logLoss": float(log_loss(labels, p, labels=[0, 1])),
            "threshold": float(threshold), "tp": int(tp), "fp": int(fp), "tn": int(tn), "fn": int(fn)}


def serialize_student(student, threshold):
    tree = student.tree_
    nodes = []
    for index in range(tree.node_count):
        if tree.children_left[index] < 0:
            nodes.append({"value": float(np.clip(tree.value[index][0][0], 0, 1))})
        else:
            nodes.append({"featureIndex": int(tree.feature[index]), "threshold": float(tree.threshold[index]),
                          "left": int(tree.children_left[index]), "right": int(tree.children_right[index])})
    return {"type": "regression_tree", "featureNames": FEATURES, "nodes": nodes, "root": 0,
            "threshold": threshold, "maxDepth": int(student.get_depth()), "leafCount": int(student.get_n_leaves()),
            "inputPrecision": "float32", "target": "teacher_probability"}


def predict_student(model, rows):
    values = np.asarray(rows, dtype=np.float32)
    if model["type"] == "additive_regression_trees":
        output = np.full(len(values), model["baseValue"], dtype=float)
        for tree in model["trees"]:
            output += model["learningRate"] * predict_tree(tree, values)
        return np.clip(output, *model["clip"])
    return predict_tree(model, values)


def predict_tree(model, values):
    output = []
    for row in values:
        index = model["root"]
        while "value" not in model["nodes"][index]:
            node = model["nodes"][index]
            index = node["left"] if float(row[node["featureIndex"]]) <= node["threshold"] else node["right"]
        output.append(model["nodes"][index]["value"])
    return np.asarray(output)


def serialize_ensemble(student, scale, threshold):
    trees = []
    for estimator in student.estimators_.ravel():
        original = estimator.tree_
        nodes = []
        for index in range(original.node_count):
            if original.children_left[index] < 0:
                nodes.append({"value": float(original.value[index][0][0])})
            else:
                nodes.append({"featureIndex": int(original.feature[index]), "threshold": float(original.threshold[index]),
                              "left": int(original.children_left[index]), "right": int(original.children_right[index])})
        trees.append({"root": 0, "nodes": nodes})
    return {"type": "additive_regression_trees", "inputPrecision": "float32", "featureNames": STUDENT_FEATURES,
            "baseValue": float(student.init_.constant_[0][0] * scale),
            "learningRate": float(student.learning_rate * scale), "trees": trees, "clip": [0, 1],
            "threshold": float(threshold), "alertEnabled": bool(threshold < 1), "treeCount": len(trees),
            "nodeCount": sum(len(tree["nodes"]) for tree in trees), "calibrationScale": float(scale)}


def canonical_bundle_sha256(bundle):
    # Match the deployed JS importer's JSON.stringify digest exactly, including float formatting.
    result = subprocess.run(["node", "--input-type=module", "-e",
        "import fs from 'node:fs';import{createHash}from'node:crypto';const b=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(createHash('sha256').update(JSON.stringify(b)).digest('hex'));"],
        input=json.dumps(bundle, allow_nan=False), text=True, capture_output=True, check=True)
    return result.stdout.strip()


def inner_partitions(orders, train):
    boundary = orders.loc[train[int(len(train) * .85)], "order_purchase_timestamp"]
    purchase = orders["order_purchase_timestamp"]
    delivered = orders["order_delivered_customer_date"]
    fit = train[((purchase.iloc[train] < boundary) & (delivered.iloc[train] < boundary)).to_numpy()]
    calibration = train[(purchase.iloc[train] >= boundary).to_numpy()]
    if len(fit) < 100 or len(calibration) < 20:
        raise ValueError("Insufficient chronological fit/calibration data")
    if np.intersect1d(fit, calibration).size:
        raise AssertionError("Calibration observations entered the fit set")
    return fit, calibration, boundary


def teacher_model():
    from sklearn.ensemble import HistGradientBoostingClassifier
    return HistGradientBoostingClassifier(max_leaf_nodes=15, max_iter=180, learning_rate=.08,
        l2_regularization=2., early_stopping=False, random_state=SEED)


def temporal_oof_targets(orders, features, train, fit):
    """Expanding-window teachers never see a fold's labels or immature earlier outcomes."""
    purchase, delivered = orders["order_purchase_timestamp"], orders["order_delivered_customer_date"]
    y = orders["label"].to_numpy(dtype=int)
    targets = np.full(len(orders), np.nan)
    boundaries = [.3, .5, .7, .85]
    diagnostics = []
    for lower, upper in zip(boundaries[:-1], boundaries[1:]):
        start = purchase.iloc[train[int(len(train) * lower)]]
        end = purchase.iloc[train[int(len(train) * upper)]]
        earlier = train[((purchase.iloc[train] < start) & (delivered.iloc[train] < start)).to_numpy()]
        held = fit[((purchase.iloc[fit] >= start) & (purchase.iloc[fit] < end)).to_numpy()]
        if len(held) == 0 or len(earlier) < 100 or set(y[earlier]) != {0, 1}:
            raise ValueError("Insufficient mature observations in a frozen OOF fold")
        model = teacher_model().fit(features[earlier], y[earlier])
        targets[held] = model.predict_proba(features[held])[:, 1]
        diagnostics.append({"start": start.isoformat(), "end": end.isoformat(),
                            "fitSamples": len(earlier), "targetSamples": len(held),
                            "latestFitLabelAt": delivered.iloc[earlier].max().isoformat()})
    return targets, diagnostics


def constrained_threshold(labels, probabilities):
    """Use validation only, with fixed precision and false-positive constraints."""
    labels, probabilities = np.asarray(labels), np.asarray(probabilities)
    options = []
    for threshold in np.linspace(.01, .99, 99):
        predicted = probabilities >= threshold
        tp, fp = np.sum(predicted & (labels == 1)), np.sum(predicted & (labels == 0))
        precision = tp / (tp + fp) if tp + fp else 0.
        recall = tp / np.sum(labels == 1)
        fpr = fp / np.sum(labels == 0)
        if precision >= .2 and fpr <= .05:
            options.append((recall, -fpr, threshold))
    return float(max(options)[2]) if options else 1.


def freeze_v2_protocol(provenance, previous):
    definition = {"version": V2_PROTOCOL_VERSION, "seed": SEED,
        "teacherFeatureNames": TEACHER_FEATURES, "studentFeatureNames": STUDENT_FEATURES,
        "sourceSha256": [source["sha256"] for source in provenance["sources"]],
        "previousArtifactSha256": canonical_bundle_sha256(previous),
        "outerSplit": "original boundaries fixed before physical completeness filtering; labels mature strictly before next partition",
        "validationStart": FROZEN_VALIDATION_START, "testStart": FROZEN_TEST_START,
        "physicalPredictors": PHYSICAL_FEATURES, "geography": "static postal centroids and haversine; no labels",
        "historyPopulation": "original 95195 eligible orders before physical joins; histories not recomputed after missingness exclusions",
        "innerSplit": "none; full mature outer train fits teacher and student; identity probability calibration",
        "revisionReason": "two limited 10-feature grids failed validation after removing freight information; added five physical measurements and label-free postal distance; no V2 test evaluation occurred",
        "oofFractions": [], "teacher": {"maxLeafNodes": 15, "maxIter": 180, "learningRate": .08, "l2Regularization": 2.},
        "targets": [{"name": "hybrid_teacher_observed", "softWeight": .5, "hardWeight": .5},
                    {"name": "hybrid_teacher_observed", "softWeight": .25, "hardWeight": .75}],
        "architectures": [{"depth": depth, "trees": trees} for depth, trees in V2_ARCHITECTURES],
        "studentLearningRate": .1, "studentMinSamplesLeaf": 80,
        "calibrationScales": [1.], "selection": "minimum validation Brier; ties prefer smaller JSON",
        "threshold": {"minimumPrecision": .2, "maximumFalsePositiveRate": .05, "objective": "maximum recall; otherwise no-alert threshold 1"},
        "bootstrap": {"replicates": 500, "unit": "purchase-date block", "confidence": .95},
        "testPreviouslyInspected": True, "v2TestEvaluationLimit": 1,
        "strictGate": "test Brier better than baseline and V1 with paired block 95% upper delta below zero; test AUC/AP no worse than either",
        "assistiveGate": "validation and test >=1000; Brier below baseline and V1 and AUC/AP no lower than either in both periods"}
    path = RUNTIME / "protocol-v2.json"
    if path.exists():
        frozen = json.loads(path.read_text(encoding="utf-8"))
        if frozen["definition"].get("version") in ["OLIST_DISTILLATION_V2_FROZEN_1", "OLIST_DISTILLATION_V2_FROZEN_2"]:
            if (RUNTIME / "test-evaluation-v2.json").exists():
                raise ValueError("Cannot revise protocol after a V2 test evaluation")
            first_selection = json.loads((RUNTIME / "selection-v2.json").read_text(encoding="utf-8"))
            failure_name = "failed-selection-v2-second.json" if frozen["definition"]["version"].endswith("_2") else "failed-selection-v2-initial.json"
            atomic_json(RUNTIME / failure_name, {"protocol": frozen,
                "selected": first_selection["selected"], "validationMetrics": first_selection["validationMetrics"],
                "previousValidationMetrics": first_selection["previousValidationMetrics"], "testEvaluated": False,
                "reason": definition["revisionReason"]})
            atomic_json(path, {"frozenAt": utcnow(), "trainingCodeSha256": digest(Path(__file__)), "definition": definition})
        elif frozen["definition"] != definition:
            raise ValueError("V2 protocol is frozen; do not alter candidates after observing the benchmark")
    else:
        atomic_json(path, {"frozenAt": utcnow(), "trainingCodeSha256": digest(Path(__file__)), "definition": definition})
    return digest(path), definition


def select_v2(orders, features, provenance, previous):
    from sklearn.ensemble import GradientBoostingRegressor
    from sklearn.metrics import brier_score_loss
    from threadpoolctl import threadpool_limits
    partitions, _, _ = temporal_splits(orders, [FROZEN_VALIDATION_START, FROZEN_TEST_START])
    train, valid = partitions["train"], partitions["validation"]
    fit = train
    protocol_sha, protocol = freeze_v2_protocol(provenance, previous)
    y = orders["label"].to_numpy(dtype=int)
    x = features[:, STUDENT_FEATURE_INDICES]
    with threadpool_limits(limits=2):
        teacher = teacher_model().fit(features[fit], y[fit])
        soft = teacher.predict_proba(features[fit])[:, 1]
        targets = [("hybrid_teacher_observed", fit, .5 * soft + .5 * y[fit], .5, .5),
                   ("hybrid_teacher_observed", fit, .25 * soft + .75 * y[fit], .25, .75)]
        candidates, winner, winner_key = [], None, None
        for target_name, training_indices, target, soft_weight, hard_weight in targets:
            for depth, trees in V2_ARCHITECTURES:
                candidate = GradientBoostingRegressor(n_estimators=trees, max_depth=depth,
                    learning_rate=.1, min_samples_leaf=80, loss="squared_error", random_state=SEED)
                candidate.fit(x[training_indices], target)
                scale = 1.
                valid_p = np.clip(scale * candidate.predict(x[valid]), 0, 1)
                threshold = constrained_threshold(y[valid], valid_p)
                serialized = serialize_ensemble(candidate, scale, threshold)
                size = len(json.dumps(serialized, separators=(",", ":"), allow_nan=False).encode())
                row = {"target": target_name, "softWeight": soft_weight, "hardWeight": hard_weight,
                    "depth": depth, "trees": trees, "fitSamples": len(training_indices),
                    "calibrationSamples": 0, "calibrationScale": scale,
                    "validationBrier": float(brier_score_loss(y[valid], valid_p)), "modelBytes": size,
                    "withinSizeBudget": size <= 165000}
                candidates.append(row)
                print(json.dumps({"selectionCandidate": row}, separators=(",", ":")), flush=True)
                key = (row["validationBrier"], size)
                if row["withinSizeBudget"] and (winner_key is None or key < winner_key):
                    winner_key = key
                    winner = {"student": candidate, "model": serialized, "scale": scale,
                              "fitIndices": training_indices, "selected": row}
        if winner is None:
            raise ValueError("No frozen candidate fits the model size budget")
    teacher_valid = teacher.predict_proba(features[valid])[:, 1]
    baseline_probability = float(y[fit].mean())
    probabilities = {"baseline": np.full(len(valid), baseline_probability), "teacher": teacher_valid,
                     "student": predict_student(winner["model"], x[valid])}
    thresholds = {name: constrained_threshold(y[valid], p) for name, p in probabilities.items()}
    winner["model"]["threshold"] = thresholds["student"]
    old_valid = predict_student(previous["models"]["student"], features[valid, :len(FEATURES)])
    selection = {**winner, "teacher": teacher, "baselineProbability": baseline_probability,
        "thresholds": thresholds, "protocolSha256": protocol_sha, "protocol": protocol,
        "validationMetrics": {name: metrics(y[valid], p, thresholds[name]) for name, p in probabilities.items()},
        "previousValidationMetrics": metrics(y[valid], old_valid, previous["models"]["student"]["threshold"]),
        "candidates": candidates, "oof": [],
        "inner": {"fitSamples": len(fit), "studentFitSamples": len(winner["fitIndices"]),
                  "calibrationSamples": 0, "calibrationStart": None,
                  "innerImmatureLabelsExcluded": 0,
                  "latestFitLabelAt": orders.loc[fit, "order_delivered_customer_date"].max().isoformat()},
        "sourceSha256": [source["sha256"] for source in provenance["sources"]]}
    import joblib
    temporary = RUNTIME / "selection-v2.joblib.tmp"
    joblib.dump(selection, temporary)
    os.replace(temporary, RUNTIME / "selection-v2.joblib")
    atomic_json(RUNTIME / "selection-v2.json", {key: selection[key] for key in ["selected", "protocolSha256", "validationMetrics", "previousValidationMetrics", "candidates", "oof", "inner"]})
    return selection


def paired_block_bootstrap(labels, dates, probabilities, repeats=500):
    from sklearn.metrics import average_precision_score, roc_auc_score
    y = np.asarray(labels)
    blocks = [np.flatnonzero(dates == day) for day in np.unique(dates)]
    random = np.random.default_rng(SEED)
    deltas = {name: {key: [] for key in ["brier", "rocAuc", "prAuc"]} for name in ["baseline", "previousStudent"]}
    p = probabilities["student"]
    for _ in range(repeats):
        indices = np.concatenate([blocks[index] for index in random.integers(0, len(blocks), len(blocks))])
        if len(np.unique(y[indices])) != 2:
            continue
        for name in deltas:
            other = probabilities[name]
            deltas[name]["brier"].append(float(np.mean((p[indices] - y[indices]) ** 2 - (other[indices] - y[indices]) ** 2)))
            deltas[name]["rocAuc"].append(float(roc_auc_score(y[indices], p[indices]) - roc_auc_score(y[indices], other[indices])))
            deltas[name]["prAuc"].append(float(average_precision_score(y[indices], p[indices]) - average_precision_score(y[indices], other[indices])))
    return {"unit": "purchase-date block", "dateBlocks": len(blocks), "requestedReplicates": repeats,
        "confidence": .95, "direction": "student minus comparator; negative Brier and positive AUC/AP favor student",
        "comparisons": {name: {key: {"lower": float(np.quantile(value, .025)), "upper": float(np.quantile(value, .975))} for key, value in values.items()} for name, values in deltas.items()}}


def deployment_eligibility(validation, test_metrics, previous_validation, previous_test, bootstrap, sizes):
    def wins(student, baseline, old):
        return student["brier"] < min(baseline["brier"], old["brier"]) and all(student[key] >= max(baseline[key], old[key]) for key in ["rocAuc", "prAuc"])
    valid_pass = wins(validation["student"], validation["baseline"], previous_validation)
    test_pass = wins(test_metrics["student"], test_metrics["baseline"], previous_test)
    ci_pass = all(bootstrap["comparisons"][name]["brier"]["upper"] < 0 for name in ["baseline", "previousStudent"])
    enough = min(sizes) >= 1000
    strict = bool(test_pass and ci_pass and enough)
    assistive = bool(valid_pass and test_pass and enough)
    return {"strict": {"eligible": strict, "status": "STATISTICALLY_VALIDATED" if strict else "NOT_STATISTICALLY_VALIDATED",
                       "reason": "frozen paired date-block Brier intervals exclude zero against both comparators" if strict else "strict point/interval/sample criterion not met"},
            "assistive": {"eligible": assistive, "status": "ASSISTIVE_EXTERNAL_ONLY" if assistive else "NOT_ELIGIBLE",
                          "reason": "validation and test probability metrics beat fixed comparators" if assistive else "frozen validation/test probability or sample criterion not met"},
            "validationPointGate": bool(valid_pass), "testPointGate": bool(test_pass), "minimumSamplesGate": enough,
            "uncertainCI": not ci_pass, "campusCreditEligible": False}


def evaluate_v2(orders, features, provenance, previous, raw_orders, raw_items, excluded, selection):
    from sklearn import __version__ as sklearn_version
    partitions, summary, dropped = temporal_splits(orders, [FROZEN_VALIDATION_START, FROZEN_TEST_START])
    train, valid, test = (partitions[name] for name in ["train", "validation", "test"])
    y = orders["label"].to_numpy(dtype=int)
    x = features[:, STUDENT_FEATURE_INDICES]
    probabilities = {"baseline": np.full(len(orders), selection["baselineProbability"]),
        "teacher": selection["teacher"].predict_proba(features)[:, 1],
        "student": predict_student(selection["model"], x)}
    reference = np.clip(selection["student"].predict(x) * selection["scale"], 0, 1)
    maximum_error = float(np.max(np.abs(reference - probabilities["student"])))
    if maximum_error > 1e-12:
        raise AssertionError("Serialized additive trees differ from sklearn")
    old = predict_student(previous["models"]["student"], features[:, :len(FEATURES)])
    previous_threshold = constrained_threshold(y[valid], old[valid])
    previous_validation = metrics(y[valid], old[valid], previous_threshold)
    final_metrics = {name: metrics(y[test], p[test], selection["thresholds"][name]) for name, p in probabilities.items()}
    previous_metrics = metrics(y[test], old[test], previous_threshold)
    bootstrap = paired_block_bootstrap(y[test], orders.loc[test, "order_purchase_timestamp"].dt.strftime("%Y-%m-%d").to_numpy(),
        {"student": probabilities["student"][test], "baseline": probabilities["baseline"][test], "previousStudent": old[test]})
    eligibility = deployment_eligibility(selection["validationMetrics"], final_metrics, previous_validation, previous_metrics, bootstrap, [len(valid), len(test)])
    fidelity = {}
    for name, indices in partitions.items():
        difference = probabilities["student"][indices] - probabilities["teacher"][indices]
        fidelity[name] = {"mae": float(np.mean(np.abs(difference))), "rmse": float(np.sqrt(np.mean(difference ** 2)))}
    fit = selection["fitIndices"]
    minima, maxima = x[fit].min(axis=0), x[fit].max(axis=0)
    in_range = test[np.all((x[test] >= minima) & (x[test] <= maxima), axis=1)]
    chosen = in_range[np.unique(np.linspace(0, len(in_range) - 1, min(20, len(in_range)), dtype=int))] if len(in_range) else []
    serving_cases = [{"id": "olist-" + hashlib.sha256(("OLIST_SOURCE_REPLAY:" + str(orders.iloc[index]["order_id"])).encode()).hexdigest()[:24],
        "features": dict(zip(STUDENT_FEATURES, map(float, x[index]))),
        "observedAt": orders.iloc[index]["order_purchase_timestamp"].isoformat(), "observedLabel": int(y[index])} for index in chosen]
    units = ["items", "days", "hour_0_23", "weekday_monday_0", "orders", "ratio", "days", "days", "orders", "ratio", "kg", "liters", "cm", "boolean", "km"]
    examples = [{"features": dict(zip(STUDENT_FEATURES, map(float, x[index]))),
        "studentProbability": float(probabilities["student"][index]), "observedLabel": int(y[index]),
        "teacherProbability": float(probabilities["teacher"][index])} for index in list(chosen)[:3]]
    if not examples:
        raise ValueError("No test covariate examples fall within student.fit ranges")
    usable = np.concatenate(list(partitions.values()))
    selected = selection["selected"]
    selection["model"]["alertEnabled"] = bool(selection["model"]["threshold"] < 1)
    bundle = {"schemaVersion": 2, "sourceType": SOURCE_TYPE, "labelSource": "source_observed_delivery",
        "distillationTargets": "teacher_probability_and_observed_train_label" if selected["hardWeight"] else "teacher_probability",
        "usage": "RESEARCH_ONLY", "createdAt": utcnow(), "provenance": provenance,
        "dataset": {"rawOrders": raw_orders, "rawItems": raw_items, "eligibleOrders": len(orders), "usableSamples": len(usable),
            "positiveLabels": int(y[usable].sum()), "negativeLabels": int((y[usable] == 0).sum()), "excluded": {**excluded, **dropped},
            "observedStart": orders["order_purchase_timestamp"].min().isoformat(), "observedEnd": orders["order_purchase_timestamp"].max().isoformat()},
        "splits": summary, "models": {"baseline": {"type": "constant", "probability": selection["baselineProbability"], "threshold": selection["thresholds"]["baseline"]},
            "teacher": {"type": "HistGradientBoostingClassifier", "trainedOn": "mature_full_outer_train_labels", "maxLeafNodes": 15, "maxIterations": 180,
                        "learningRate": .08, "threshold": selection["thresholds"]["teacher"], "binaryIncluded": False},
            "student": selection["model"]},
        "report": {"evaluationPartition": "test", "metrics": final_metrics, "validationMetrics": selection["validationMetrics"], "fidelity": fidelity,
            "previousStudent": {"artifactSha256": selection["protocol"]["previousArtifactSha256"], "metrics": previous_metrics, "validationMetrics": previous_validation,
                "originalThreshold": previous["models"]["student"]["threshold"], "originalMetrics": previous["report"]["metrics"]["student"],
                "comparisonCohort": "same physically complete orders and fixed original time boundaries; differs from the full V1 benchmark population"},
            "thresholdPolicy": "all models, including the unchanged V1 tree, select threshold using validation precision>=0.20 and falsePositiveRate<=0.05; maximize recall; threshold=1 disables alerts",
            "selection": {"criterion": "frozen physical-feature finite hybrid grid, validation Brier, identity calibration; no test-based selection", "selected": selected, "candidates": selection["candidates"]},
            "evaluationProtocol": {"protocolSha256": selection["protocolSha256"], "testPreviouslyInspected": True, "testEvaluationCount": 1,
                "claimsIndependentGeneralization": False, "note": "V1 test results were previously inspected; V2 candidates were frozen before one final evaluation on this existing benchmark",
                "inner": selection["inner"], "oof": selection["oof"], "teacherFeatureNames": TEACHER_FEATURES,
                "studentFeatureNames": STUDENT_FEATURES, "studentFeatureIndices": STUDENT_FEATURE_INDICES},
            "distillationWeights": {"softWeight": selected["softWeight"], "hardWeight": selected["hardWeight"], "targetSource": selected["target"]},
            "bootstrap": bootstrap, "deploymentEligibility": eligibility,
            "servingCoverage": {"inRange": len(in_range), "total": len(test), "rate": len(in_range) / len(test)},
            "inRangeMetrics": {"baseline": metrics(y[in_range], probabilities["baseline"][in_range], selection["thresholds"]["baseline"]),
                "student": metrics(y[in_range], probabilities["student"][in_range], selection["thresholds"]["student"]),
                "previousStudent": metrics(y[in_range], old[in_range], previous_threshold)},
            "labelDefinition": "late = actual_delivery_timestamp > estimated_delivery_timestamp; 1=late, 0=on-time",
            "labelAvailability": "actual delivery strictly before each training, calibration, validation or historical observation cutoff",
            "limitations": ["Previously inspected external benchmark, not new independent generalization evidence", "Late delivery is not a finding of seller fault or campus credit breach",
                "Only single-seller delivered orders with complete physical dimensions and postal geography; exact estimated timestamps including midnight", "Teacher has 17 source features; student excludes currency amounts and uses 15 transferable features",
                "Mature full outer train only; no extra calibration fold; validation selects the frozen finite hybrid grid", "Serving cases are real historical Olist replay, not campus orders or new student transactions",
                "Prediction is advisory in the Olist delivery domain and cannot penalize users"]},
        "serving": {"domain": "OLIST_DELIVERY", "rangeScope": "selected_student_fit_only", "mode": "HISTORICAL_SOURCE_REPLAY",
            "features": [{"name": name, "min": float(minima[index]), "max": float(maxima[index]), "unit": units[index]} for index, name in enumerate(STUDENT_FEATURES)],
            "cases": serving_cases, "caseSelection": "evenly spaced test observations after covariate-only train-range filtering; labels not used", "inRangeTestSamples": len(in_range), "abstainedTestSamples": len(test) - len(in_range)},
        "verification": {"examples": examples, "sklearnJsonMaximumError": maximum_error},
        "reproducibility": {"seed": SEED, "python": platform.python_version(), "numpy": np.__version__, "pandas": pd.__version__, "scikitLearn": sklearn_version,
                            "evaluationCodeSha256": digest(Path(__file__))}}
    if len(json.dumps(bundle, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode()) > 200000:
        raise ValueError("Frozen selected model exceeds the complete 200000-byte bundle budget; do not use test results to select another")
    return bundle


def train_bundle(orders, features, provenance, raw_orders, raw_items, excluded):
    from sklearn import __version__ as sklearn_version
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.metrics import brier_score_loss
    from sklearn.tree import DecisionTreeRegressor
    from threadpoolctl import threadpool_limits
    partitions, split_summary, dropped = temporal_splits(orders)
    train, valid, test = (partitions[k] for k in ["train", "validation", "test"])
    y = orders["label"].to_numpy(dtype=int)
    teacher_candidates, selected_teacher = [], None
    best_teacher_brier = math.inf
    # Fixed small grid, no internal random split or early-stopping holdout.
    with threadpool_limits(limits=2):
        for leaves in [15, 31]:
            candidate = HistGradientBoostingClassifier(max_leaf_nodes=leaves, max_iter=180,
                learning_rate=.08, l2_regularization=2., early_stopping=False, random_state=SEED)
            candidate.fit(features[train], y[train])
            value = float(brier_score_loss(y[valid], candidate.predict_proba(features[valid])[:, 1]))
            teacher_candidates.append({"maxLeafNodes": leaves, "validationBrier": value})
            if value < best_teacher_brier:
                selected_teacher, best_teacher_brier = candidate, value
        teacher_probabilities = selected_teacher.predict_proba(features)[:, 1]
        student_candidates, selected_student = [], None
        best_student_brier = math.inf
        for depth in [3, 4, 5]:
            for minimum_leaf in [80, 200]:
                candidate = DecisionTreeRegressor(max_depth=depth, min_samples_leaf=minimum_leaf, random_state=SEED)
                # The student sees teacher soft targets only, never actual training labels.
                candidate.fit(features[train], teacher_probabilities[train])
                p = candidate.predict(features[valid])
                value = float(brier_score_loss(y[valid], p))
                student_candidates.append({"maxDepth": depth, "minSamplesLeaf": minimum_leaf, "validationBrier": value})
                if value < best_student_brier:
                    selected_student, best_student_brier = candidate, value
        student_probabilities = selected_student.predict(features)
    baseline_probability = float(y[train].mean())
    all_probabilities = {"baseline": np.full(len(y), baseline_probability),
                         "teacher": teacher_probabilities, "student": student_probabilities}
    thresholds = {name: choose_threshold(y[valid], p[valid]) for name, p in all_probabilities.items()}
    student_json = serialize_student(selected_student, thresholds["student"])
    if not np.allclose(predict_student(student_json, features), student_probabilities, rtol=0, atol=1e-12):
        raise AssertionError("JSON tree predictions differ from fitted sklearn student")
    final_metrics = {name: metrics(y[test], p[test], thresholds[name]) for name, p in all_probabilities.items()}
    fidelity = {}
    for name, indices in partitions.items():
        difference = student_probabilities[indices] - teacher_probabilities[indices]
        fidelity[name] = {"mae": float(np.mean(np.abs(difference))),
                          "rmse": float(np.sqrt(np.mean(difference ** 2))),
                          "thresholdAgreement": float(np.mean((student_probabilities[indices] >= thresholds["student"]) ==
                                                               (teacher_probabilities[indices] >= thresholds["teacher"])))}
    examples = []
    negative = test[y[test] == 0][0]
    positive = test[y[test] == 1][0]
    for index in dict.fromkeys([int(negative), int(positive), int(test[len(test) // 2])]):
        examples.append({"features": dict(zip(FEATURES, map(float, features[index]))),
                         "studentProbability": float(student_probabilities[index]), "observedLabel": int(y[index]),
                         "teacherProbability": float(teacher_probabilities[index])})
    usable = np.concatenate(list(partitions.values()))
    bundle = {"schemaVersion": 1, "sourceType": SOURCE_TYPE, "labelSource": "source_observed_delivery",
              "distillationTargets": "teacher_probability", "usage": "RESEARCH_ONLY", "createdAt": utcnow(),
              "provenance": provenance,
              "dataset": {"rawOrders": raw_orders, "rawItems": raw_items, "eligibleOrders": len(orders),
                          "usableSamples": len(usable), "positiveLabels": int(y[usable].sum()),
                          "negativeLabels": int((y[usable] == 0).sum()), "excluded": {**excluded, **dropped},
                          "observedStart": orders["order_purchase_timestamp"].min().isoformat(),
                          "observedEnd": orders["order_purchase_timestamp"].max().isoformat()},
              "splits": split_summary,
              "models": {"baseline": {"type": "constant", "probability": baseline_probability, "threshold": thresholds["baseline"]},
                         "teacher": {"type": "HistGradientBoostingClassifier", "trainedOn": "observed_training_labels",
                                     "maxLeafNodes": selected_teacher.max_leaf_nodes, "maxIterations": 180,
                                     "learningRate": .08, "l2Regularization": 2., "threshold": thresholds["teacher"],
                                     "binaryIncluded": False}, "student": student_json},
              "report": {"evaluationPartition": "test", "metrics": final_metrics, "fidelity": fidelity,
                         "validationMetrics": {name: metrics(y[valid], p[valid], thresholds[name]) for name, p in all_probabilities.items()},
                         "selection": {"criterion": "minimum observed validation Brier; thresholds maximize validation F1",
                                       "teacherCandidates": teacher_candidates, "studentCandidates": student_candidates},
                         "labelDefinition": "late = actual_delivery_timestamp > estimated_delivery_timestamp; 1=late, 0=on-time",
                         "labelAvailability": "actual_delivery_timestamp; historical labels require delivery strictly before purchase",
                         "distillation": "teacher fitted on observed train labels; student fitted only on teacher train probabilities; validation selects hyperparameters and thresholds; test used only for final reporting",
                         "limitations": ["External Brazilian e-commerce delivery research, not campus trading performance",
                                         "Late delivery is not an independently reviewed risk label or a finding of seller fault",
                                         "Only delivered single-seller orders are studied; canceled and undelivered orders are excluded",
                                         "Estimated timestamps are compared literally, including midnight; calendar-day lateness is a different target",
                                         "Seller history includes only prior observed results from eligible source orders",
                                         "Teacher training soft targets are in-sample predictions, not independently observed labels",
                                         "Student compression may reduce accuracy; the measured metrics determine the result"]},
              "verification": {"examples": examples, "sklearnJsonMaximumError": float(np.max(np.abs(predict_student(student_json, features) - student_probabilities)))},
              "reproducibility": {"seed": SEED, "python": platform.python_version(), "numpy": np.__version__,
                                  "pandas": pd.__version__, "scikitLearn": sklearn_version}}
    if len(json.dumps(bundle, allow_nan=False).encode()) >= 200 * 1024:
        raise ValueError("Research bundle exceeds 200KB")
    return bundle, selected_teacher


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--version", type=int, choices=[1, 2], default=2)
    parser.add_argument("--stage", choices=["select", "evaluate", "all"], default="all")
    args = parser.parse_args()
    output = (args.output or RUNTIME / ("bundle-v2.json" if args.version == 2 else "bundle.json")).resolve()
    if not output.is_relative_to(RUNTIME.resolve()):
        raise ValueError("All generated research artifacts must remain under cloudflare/.runtime/external-olist")
    paths, provenance = download_sources(RUNTIME, physical=args.version == 2)
    raw_orders = pd.read_csv(paths["orders"], dtype={"order_id": "string", "customer_id": "string"})
    raw_items = pd.read_csv(paths["items"], dtype={"order_id": "string", "seller_id": "string", "product_id": "string"})
    orders, excluded = prepare_orders(raw_orders, raw_items)
    print("Eligible observed single-seller delivered orders: " + str(len(orders)), flush=True)
    features = causal_features(orders)
    if args.version == 2:
        original_population = len(orders)
        orders, features, physical_excluded = add_physical_features(orders, features, raw_items,
            pd.read_csv(paths["products"], dtype={"product_id": "string"}),
            pd.read_csv(paths["customers"], dtype={"customer_id": "string", "customer_zip_code_prefix": "string"}),
            pd.read_csv(paths["sellers"], dtype={"seller_id": "string", "seller_zip_code_prefix": "string"}),
            pd.read_csv(paths["geolocation"], dtype={"geolocation_zip_code_prefix": "string"}))
        excluded = {**excluded, **physical_excluded}
        print(json.dumps({"originalHistoryPopulation": original_population, "physicallyCompleteOrders": len(orders), "physicalExcluded": physical_excluded}), flush=True)
        previous_path = RUNTIME / "bundle-v1.json"
        if not previous_path.exists():
            previous = json.loads((RUNTIME / "bundle.json").read_text(encoding="utf-8"))
            if previous["schemaVersion"] != 1:
                raise ValueError("Need the preserved V1 reference bundle")
            atomic_json(previous_path, previous, compact=True)
        previous = json.loads(previous_path.read_text(encoding="utf-8"))
        final_path = RUNTIME / "bundle-v2.json"
        if final_path.exists():
            raise ValueError("V2 final benchmark evaluation already exists; do not retune or rerun it after reading test results")
        if args.stage in ["select", "all"]:
            if (RUNTIME / "selection-v2.joblib").exists():
                import joblib
                prior_selection = joblib.load(RUNTIME / "selection-v2.joblib")
                if prior_selection["protocol"]["version"] == V2_PROTOCOL_VERSION:
                    raise ValueError("V2 selection is already frozen; use --stage evaluate to evaluate that exact selection")
            selection = select_v2(orders, features, provenance, previous)
            print(json.dumps({"selectionFrozen": selection["selected"], "validationMetrics": selection["validationMetrics"], "protocolSha256": selection["protocolSha256"]}, indent=2))
            if args.stage == "select":
                return
        else:
            import joblib
            selection = joblib.load(RUNTIME / "selection-v2.joblib")
            if selection["sourceSha256"] != [source["sha256"] for source in provenance["sources"]]:
                raise ValueError("Source data changed after selection")
            if selection["protocolSha256"] != digest(RUNTIME / "protocol-v2.json"):
                raise ValueError("Frozen protocol changed after selection")
        # The marker precedes all final test predictions. A failure must be diagnosed,
        # not used as permission to search new candidates on the known test labels.
        marker = RUNTIME / "test-evaluation-v2.json"
        if marker.exists():
            raise ValueError("The frozen V2 test evaluation has already been invoked")
        atomic_json(marker, {"invokedAt": utcnow(), "protocolSha256": selection["protocolSha256"], "selection": selection["selected"]})
        bundle = evaluate_v2(orders, features, provenance, previous, len(raw_orders), len(raw_items), excluded, selection)
        atomic_json(output, bundle, compact=True)
        print(json.dumps({"bundle": str(output), "bundleBytes": output.stat().st_size,
            "artifactSha256": canonical_bundle_sha256(bundle), "metrics": bundle["report"]["metrics"],
            "previousStudent": bundle["report"]["previousStudent"], "deploymentEligibility": bundle["report"]["deploymentEligibility"],
            "bootstrap": bundle["report"]["bootstrap"], "servingCases": len(bundle["serving"]["cases"])}, ensure_ascii=True, indent=2))
        return
    bundle, teacher = train_bundle(orders, features, provenance, len(raw_orders), len(raw_items), excluded)
    atomic_json(output, bundle)
    # The teacher stays local; only the small validated JSON bundle is importable.
    import joblib
    temporary = RUNTIME / "teacher.joblib.tmp"
    joblib.dump(teacher, temporary)
    os.replace(temporary, RUNTIME / "teacher.joblib")
    print(json.dumps({"bundle": str(output), "bundleBytes": output.stat().st_size,
                      "bundleSha256": digest(output), "dataset": bundle["dataset"],
                      "splits": bundle["splits"], "metrics": bundle["report"]["metrics"],
                      "fidelity": bundle["report"]["fidelity"]}, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
