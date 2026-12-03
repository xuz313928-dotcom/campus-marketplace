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
SEED = 20261204


def utcnow():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def digest(path):
    result = hashlib.sha256()
    with Path(path).open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def atomic_json(path, value):
    """Validate the complete JSON before an atomic replacement, keeping one artifact."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(value, ensure_ascii=True, allow_nan=False, indent=2).encode("utf-8")
    json.loads(content)
    handle, temporary = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(handle, "wb") as target:
            target.write(content)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def download_sources(runtime):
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
    for key, name in FILES.items():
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
            header = temporary.open("rb").readline(2000)
            if b'"order_id"' not in header:
                raise ValueError("Unexpected CSV header instead of original Olist data")
            frame = pd.read_csv(temporary, usecols=["order_id"], dtype="string")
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


def temporal_splits(orders):
    if len(orders) < 100:
        raise ValueError("At least 100 eligible observed orders required")
    purchase, delivered = orders["order_purchase_timestamp"], orders["order_delivered_customer_date"]
    validation_start = purchase.iloc[int(len(orders) * .6)]
    test_start = purchase.iloc[int(len(orders) * .8)]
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
    predicted = p >= threshold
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
    output = []
    for row in values:
        index = model["root"]
        while "value" not in model["nodes"][index]:
            node = model["nodes"][index]
            index = node["left"] if float(row[node["featureIndex"]]) <= node["threshold"] else node["right"]
        output.append(model["nodes"][index]["value"])
    return np.asarray(output)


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
    parser.add_argument("--output", type=Path, default=RUNTIME / "bundle.json")
    args = parser.parse_args()
    output = args.output.resolve()
    if not output.is_relative_to(RUNTIME.resolve()):
        raise ValueError("All generated research artifacts must remain under cloudflare/.runtime/external-olist")
    paths, provenance = download_sources(RUNTIME)
    raw_orders = pd.read_csv(paths["orders"], dtype={"order_id": "string", "customer_id": "string"})
    raw_items = pd.read_csv(paths["items"], dtype={"order_id": "string", "seller_id": "string", "product_id": "string"})
    orders, excluded = prepare_orders(raw_orders, raw_items)
    print("Eligible observed single-seller delivered orders: " + str(len(orders)), flush=True)
    features = causal_features(orders)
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
