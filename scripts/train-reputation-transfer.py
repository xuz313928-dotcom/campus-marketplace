#!/usr/bin/env python3
"""Real seller-feedback transfer model. Never creates campus trades or review labels."""
from __future__ import annotations
import argparse, collections, hashlib, heapq, importlib.util, json
from pathlib import Path
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor

spec = importlib.util.spec_from_file_location("olist_source", Path(__file__).with_name("train-external-olist.py"))
source = importlib.util.module_from_spec(spec)
spec.loader.exec_module(source)
ROOT = source.ROOT
RUNTIME = ROOT / "cloudflare/.runtime/reputation-transfer"
FEATURES = ["reviewCount", "negativeRate", "meanStars", "recentReviewCount", "recentNegativeRate"]
PROTOCOL = {
    "version": "SELLER_FEEDBACK_TRANSFER_V1", "seed": 20261206,
    "target": "BUYER_REVIEW_AT_MOST_TWO_STARS", "origin": "EXTERNAL_OLIST",
    "features": FEATURES, "minimumHistory": 5,
    "partition": "chronological 60/20/20; purge labels not available before next partition",
    "labelAvailableAt": "max(delivery timestamp, review answer timestamp)",
    "history": "only previous single-seller delivered orders; one unambiguous review per order; strictly available before purchase",
    "teacher": {"max_depth": 3, "n_estimators": 100, "min_samples_leaf": 100},
    "student": {"max_depth": 2, "n_estimators": 80, "min_samples_leaf": 100},
    "distillation": "teacher fitted on first 70% mature train; student fitted on remaining mature train with 0.5 real + 0.5 teacher target",
    "candidates": "one frozen teacher/student; no test-based tuning",
    "gate": {"minSamplesPerPartition": 1000, "minAuc": .55, "minAveragePrecisionLift": 1.10,
             "maxBrierRatioConstant": .995, "maxBrierRatioHistory": 1.0},
    "scope": "external-validated feedback advisory; no campus probability, fault finding, credit deduction or independent campus labels",
}

def prepare(raw_orders, items, reviews):
    orders, excluded = source.prepare_orders(raw_orders, items)
    duplicate = reviews.order_id.duplicated(keep=False)
    unique = reviews.loc[~duplicate].copy()
    unique["review_answer_timestamp"] = pd.to_datetime(unique.review_answer_timestamp, errors="coerce", format="mixed")
    unique["review_score"] = pd.to_numeric(unique.review_score, errors="coerce")
    orders = orders.merge(unique[["order_id", "review_score", "review_answer_timestamp"]], on="order_id", how="left", validate="one_to_one")
    valid = (orders.review_score.isin([1, 2, 3, 4, 5]) & orders.review_answer_timestamp.notna()
             & (orders.review_answer_timestamp > orders.order_purchase_timestamp))
    excluded["ambiguousOrMissingReview"] = int((~valid).sum())
    orders = orders.loc[valid].copy().reset_index(drop=True)
    orders["available"] = orders[["review_answer_timestamp", "order_delivered_customer_date"]].max(axis=1)
    orders["label"] = (orders.review_score <= 2).astype(int)
    return orders, excluded

def history_features(orders):
    ready, result = [], []
    histories = collections.defaultdict(lambda: {"n": 0, "bad": 0, "stars": 0, "recent": collections.deque()})
    for i, r in enumerate(orders.to_dict("records")):
        purchase = r["order_purchase_timestamp"]
        while ready and ready[0][0] < purchase:
            available, _, seller, stars = heapq.heappop(ready)
            h = histories[seller]
            h["n"] += 1; h["bad"] += stars <= 2; h["stars"] += stars
            h["recent"].append((available, stars <= 2))
        h = histories[r["sellerId"]]
        while h["recent"] and h["recent"][0][0] < purchase - pd.Timedelta(days=30):
            h["recent"].popleft()
        n, recent = h["n"], len(h["recent"])
        result.append([n, (h["bad"] + 1) / (n + 2), h["stars"] / n if n else 3,
                       recent, (sum(b for _, b in h["recent"]) + 1) / (recent + 2)])
        heapq.heappush(ready, (r["available"], i, r["sellerId"], int(r["review_score"])))
    return np.asarray(result, dtype=np.float32)

def data():
    source.FILES = {**source.FILES, "reviews": "olist_order_reviews_dataset.csv"}
    paths, provenance = source.download_sources(source.RUNTIME)
    orders, excluded = prepare(pd.read_csv(paths["orders"]), pd.read_csv(paths["items"]), pd.read_csv(paths["reviews"]))
    x = history_features(orders)
    purchase = orders.order_purchase_timestamp
    v, t = purchase.iloc[int(len(orders) * .6)], purchase.iloc[int(len(orders) * .8)]
    masks = {"train": (purchase < v) & (orders.available < v),
             "validation": (purchase >= v) & (purchase < t) & (orders.available < t), "test": purchase >= t}
    parts = {k: np.flatnonzero(m.to_numpy() & (x[:, 0] >= PROTOCOL["minimumHistory"])) for k, m in masks.items()}
    summary = {k: {"samples": len(p), "positive": int(orders.label.iloc[p].sum()),
                    "start": purchase.iloc[p].min().isoformat(), "end": purchase.iloc[p].max().isoformat()} for k, p in parts.items()}
    exclusions = {**excluded, "underFiveHistoricalReviews": int((x[:, 0] < 5).sum()),
                  "immatureTrainLabels": int(((purchase < v) & (orders.available >= v)).sum()),
                  "immatureValidationLabels": int(((purchase >= v) & (purchase < t) & (orders.available >= t)).sum())}
    return orders, x, parts, {"provenance": provenance, "eligibleOrders": len(orders), "splits": summary,
                             "boundaries": [v.isoformat(), t.isoformat()], "exclusions": exclusions}

def model_json(student):
    trees = []
    for estimator in student.estimators_[:, 0]:
        tree = estimator.tree_
        trees.append({"root": 0, "nodes": [{"value": float(tree.value[i, 0, 0])} if tree.children_left[i] < 0 else
                      {"featureIndex": int(tree.feature[i]), "threshold": float(tree.threshold[i]),
                       "left": int(tree.children_left[i]), "right": int(tree.children_right[i])} for i in range(tree.node_count)]})
    return {"type": "additive_regression_trees", "featureNames": FEATURES, "inputPrecision": "float32",
            "baseValue": float(student.init_.constant_[0, 0]), "learningRate": student.learning_rate,
            "clip": [0, 1], "trees": trees}

def evaluate_gate(reports):
    g = PROTOCOL["gate"]
    reasons = []
    for name, r in reports.items():
        m, c, b = r["student"], r["constant"], r["history"]
        checks = {"sampleCount": r["samples"] >= g["minSamplesPerPartition"],
                  "auc": m["rocAuc"] >= g["minAuc"], "apLift": m["prAuc"] >= c["prAuc"] * g["minAveragePrecisionLift"],
                  "constantBrier": m["brier"] <= c["brier"] * g["maxBrierRatioConstant"],
                  "historyBrier": m["brier"] <= b["brier"] * g["maxBrierRatioHistory"]}
        reasons.extend(name + ":" + key for key, ok in checks.items() if not ok)
    return {"passed": not reasons, "failedChecks": reasons, "scope": "EXTERNAL_FEEDBACK_ADVISORY", "campusValidated": False}

def campus_deployment_gate(reports):
    # The existing campus production requirements, not the weaker ranking benchmark.
    failures = ["EXTERNAL_FEEDBACK_IS_NOT_CAMPUS_RESPONSIBILITY_LABEL", "NO_INDEPENDENT_CAMPUS_VALIDATION"]
    for name, report in reports.items():
        m = report["student"]
        for key, ok in {"precision": m["precision"] >= .60, "recall": m["recall"] >= .50,
                        "f1": m["f1"] >= .60, "falsePositiveRate": m["falsePositiveRate"] <= .20}.items():
            if not ok: failures.append(name + ":" + key)
    return {"passed": False, "failedChecks": failures, "scope": "CAMPUS_REPUTATION_RISK",
            "requirements": {"precision": .60, "recall": .50, "f1": .60, "maxFalsePositiveRate": .20},
            "enabled": False, "campusValidated": False}

def select():
    if (RUNTIME / "report.json").exists():
        raise ValueError("Test already opened; do not tune this protocol against its test results")
    protocol_path = RUNTIME / "protocol.json"
    if protocol_path.exists() and json.loads(protocol_path.read_text()) != PROTOCOL:
        raise ValueError("Frozen protocol changed; create a new version instead")
    source.atomic_json(protocol_path, PROTOCOL)
    orders, x, parts, info = data()
    y = orders.label.to_numpy()
    train = parts["train"]
    boundary = orders.order_purchase_timestamp.iloc[train[int(len(train) * .7)]]
    fit = train[(orders.order_purchase_timestamp.iloc[train] < boundary) & (orders.available.iloc[train] < boundary)]
    distill = train[orders.order_purchase_timestamp.iloc[train] >= boundary]
    teacher = GradientBoostingClassifier(**PROTOCOL["teacher"], random_state=PROTOCOL["seed"]).fit(x[fit], y[fit])
    target = .5 * y[distill] + .5 * teacher.predict_proba(x[distill])[:, 1]
    student = GradientBoostingRegressor(**PROTOCOL["student"], loss="squared_error", random_state=PROTOCOL["seed"]).fit(x[distill], target)
    baseline = float(y[train].mean())
    validation = parts["validation"]
    p = np.clip(student.predict(x[validation]), 0, 1)
    threshold = source.choose_threshold(y[validation], p)
    frozen = {"student": student, "teacher": teacher, "baseline": baseline, "threshold": threshold,
              "info": info, "protocolSha256": source.digest(protocol_path), "distillSamples": len(distill), "teacherSamples": len(fit)}
    temporary = RUNTIME / "selection.joblib.tmp"
    joblib.dump(frozen, temporary); joblib.load(temporary); temporary.replace(RUNTIME / "selection.joblib")
    print(json.dumps({"protocol": PROTOCOL["version"], "teacherSamples": len(fit), "distillSamples": len(distill),
                      "splits": info["splits"], "validation": source.metrics(y[validation], p, threshold)}, indent=2))

def evaluate():
    if (RUNTIME / "report.json").exists():
        raise ValueError("Test already opened; retain the original report instead of retuning")
    frozen = joblib.load(RUNTIME / "selection.joblib")
    if source.digest(RUNTIME / "protocol.json") != frozen["protocolSha256"]:
        raise ValueError("Protocol checksum mismatch")
    orders, x, parts, info = data()
    if info != frozen["info"]: raise ValueError("Source or partitions changed after selection")
    student = model_json(frozen["student"])
    reports = {}
    vectors = []
    for name in ["validation", "test"]:
        rows = parts[name]; y = orders.label.iloc[rows].to_numpy()
        p = source.predict_student(student, x[rows])
        if np.max(np.abs(p - np.clip(frozen["student"].predict(x[rows]), 0, 1))) > 1e-10:
            raise ValueError("Serialized student differs from sklearn")
        reports[name] = {"samples": len(rows), "student": source.metrics(y, p, frozen["threshold"]),
                         "constant": source.metrics(y, np.full(len(rows), frozen["baseline"]), frozen["threshold"]),
                         "history": source.metrics(y, x[rows, 1], frozen["threshold"])}
        vectors.extend({"features": x[i].astype(float).tolist(), "prediction": float(p[j])} for j, i in enumerate(rows[:3]))
    report = {"protocol": PROTOCOL, "protocolSha256": frozen["protocolSha256"], **info,
              "teacherSamples": frozen["teacherSamples"], "distillSamples": frozen["distillSamples"],
              "metrics": reports, "advisoryBenchmarkGate": evaluate_gate(reports),
              "deploymentGate": campus_deployment_gate(reports), "createdAt": source.utcnow(),
              "limitations": ["Observed low buyer feedback is not proof of seller fault or fraud.",
                              "External time test is not campus validation; campus independent reviews remain separate.",
                              "Physical shipped goods only; no virtual goods or in-person meetups; minimum five genuine prior buyer reviews."]}
    source.atomic_json(RUNTIME / "report.json", report)
    bundle = {"formatVersion": 1, "modelVersion": PROTOCOL["version"], "report": report, "student": student,
              "threshold": frozen["threshold"], "conformance": vectors}
    source.atomic_json(RUNTIME / "bundle.json", bundle, compact=True)
    print(json.dumps({"gate": report["deploymentGate"], "metrics": reports, "modelBytes": (RUNTIME / "bundle.json").stat().st_size}, indent=2))

def export():
    """Publish only aggregate evidence and the learned artifact, never raw IDs or reviews."""
    bundle = json.loads((RUNTIME / "bundle.json").read_text())
    # Upgrade the first report's gate naming without fitting or reopening test data.
    report = bundle["report"]
    report["advisoryBenchmarkGate"] = evaluate_gate(report["metrics"])
    report["deploymentGate"] = campus_deployment_gate(report["metrics"])
    bundle["enabled"] = False
    bundle["license"] = source.LICENSE
    bundle["summary"] = {
        "modelVersion": bundle["modelVersion"], "trained": True, "enabled": False, "status": "VALIDATION_FAILED",
        "sourceName": "Olist", "sourceUrl": source.LANDING, "license": source.LICENSE,
        "target": "买家后续给出1至2星评价", "campusIndependentLabelsAdded": 0,
        "eligibleOrders": report["eligibleOrders"], "trainSamples": report["splits"]["train"]["samples"],
        "teacherSamples": report["teacherSamples"], "studentSamples": report["distillSamples"],
        "validationSamples": report["splits"]["validation"]["samples"], "testSamples": report["splits"]["test"]["samples"],
        "metrics": report["metrics"], "deploymentGate": report["deploymentGate"],
        "reason": "误报率超出本站上线标准，且外部差评不能作为本站责任违约真值。",
        "sourceOutcome": "原始买家评价，非人工生成标签", "trainedAt": report["createdAt"],
    }
    source.atomic_json(ROOT / "backend/src/main/resources/models/reputation-feedback-v1.json", bundle, compact=True)
    source.atomic_json(RUNTIME / "report.json", report)
    source.atomic_json(RUNTIME / "bundle.json", bundle, compact=True)
    print(json.dumps({"enabled": False, "deploymentGate": report["deploymentGate"],
                      "artifactSha256": source.digest(ROOT / "backend/src/main/resources/models/reputation-feedback-v1.json")}))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(); parser.add_argument("stage", choices=["select", "evaluate", "export"])
    args = parser.parse_args(); {"select": select, "evaluate": evaluate, "export": export}[args.stage]()
