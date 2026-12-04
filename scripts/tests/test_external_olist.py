"""Isolated fixtures verify causal features and model serialization; no business writes."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

import numpy as np
import pandas as pd

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("external_olist", Path(__file__).resolve().parents[1] / "train-external-olist.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def prepared_order(index, purchase, delivered, estimate, seller="seller-a"):
    return {"order_id": str(index), "sellerId": seller, "orderValue": 10., "freightValue": 2., "itemCount": 1,
            "order_purchase_timestamp": pd.Timestamp(purchase), "order_delivered_customer_date": pd.Timestamp(delivered),
            "order_estimated_delivery_date": pd.Timestamp(estimate),
            "label": int(pd.Timestamp(delivered) > pd.Timestamp(estimate))}


class ExternalOlistTest(unittest.TestCase):
    def test_order_filters_and_observed_labels_reconcile(self):
        orders = pd.DataFrame([
            {"order_id": "a", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "2020-01-03", "order_estimated_delivery_date": "2020-01-02"},
            {"order_id": "b", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "2020-01-02", "order_estimated_delivery_date": "2020-01-03"},
            {"order_id": "c", "order_status": "canceled", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": None, "order_estimated_delivery_date": "2020-01-03"},
            {"order_id": "d", "order_status": "delivered", "order_purchase_timestamp": "2020-01-01", "order_delivered_customer_date": "invalid", "order_estimated_delivery_date": "2020-01-03"},
        ])
        items = pd.DataFrame([
            {"order_id": order, "order_item_id": item, "seller_id": seller, "price": 10, "freight_value": 2}
            for order, item, seller in [("a", 1, "one"), ("b", 1, "one"), ("b", 2, "two"), ("c", 1, "one"), ("d", 1, "one")]
        ])
        eligible, dropped = module.prepare_orders(orders, items)
        self.assertEqual(eligible["order_id"].tolist(), ["a"])
        self.assertEqual(eligible["label"].tolist(), [1])
        self.assertEqual(dropped["notSingleSeller"], 1)
        self.assertEqual(dropped["notDelivered"], 1)
        self.assertEqual(dropped["missingOrInvalidTimes"], 1)
        self.assertEqual(len(eligible) + sum(dropped.values()), len(orders))

    def test_equal_delivery_time_is_not_available_to_current_order(self):
        orders = pd.DataFrame([
            prepared_order(0, "2020-01-01", "2020-01-03", "2020-01-02"),
            prepared_order(1, "2020-01-02", "2020-01-04", "2020-01-05"),
            prepared_order(2, "2020-01-03", "2020-01-05", "2020-01-06"),
            prepared_order(3, "2020-01-03 00:00:01", "2020-01-06", "2020-01-07"),
        ])
        x = module.causal_features(orders)
        count = module.FEATURES.index("sellerCompletedCount")
        rate = module.FEATURES.index("sellerLateRate")
        self.assertEqual(x[:, count].tolist(), [0, 0, 0, 1])
        self.assertAlmostEqual(x[3, rate], 2 / 3)

    def test_current_and_future_outcomes_cannot_change_current_features(self):
        orders = pd.DataFrame([
            prepared_order(0, "2020-01-01", "2020-01-02", "2020-01-03"),
            prepared_order(1, "2020-01-04", "2020-01-06", "2020-01-07"),
            prepared_order(2, "2020-01-05", "2020-01-08", "2020-01-09"),
        ])
        original = module.causal_features(orders)
        orders.loc[1, "order_delivered_customer_date"] = pd.Timestamp("2020-02-01")
        orders.loc[1, "label"] = 1
        orders.loc[2, "order_delivered_customer_date"] = pd.Timestamp("2020-03-01")
        orders.loc[2, "label"] = 1
        np.testing.assert_array_equal(module.causal_features(orders), original)

    def test_temporal_split_discards_unavailable_labels_and_keeps_equal_times_together(self):
        rows = []
        start = pd.Timestamp("2020-01-01")
        for index in range(250):
            purchase = start + pd.Timedelta(days=index)
            duration = 2 if index % 2 == 0 else 8
            rows.append(prepared_order(index, purchase, purchase + pd.Timedelta(days=duration), purchase + pd.Timedelta(days=5)))
        orders = pd.DataFrame(rows)
        parts, summary, dropped = module.temporal_splits(orders)
        validation_start = pd.Timestamp(summary["validation"]["start"])
        test_start = pd.Timestamp(summary["test"]["start"])
        self.assertTrue((orders.loc[parts["train"], "order_delivered_customer_date"] < validation_start).all())
        self.assertTrue((orders.loc[parts["validation"], "order_delivered_customer_date"] < test_start).all())
        self.assertGreater(dropped["trainLabelsNotAvailableBeforeValidation"], 0)
        self.assertGreater(dropped["validationLabelsNotAvailableBeforeTest"], 0)
        self.assertEqual(sum(len(x) for x in parts.values()) + sum(dropped.values()), len(orders))
        # A timestamp on a boundary is assigned wholly to the later purchase period.
        orders.loc[149, "order_purchase_timestamp"] = orders.loc[150, "order_purchase_timestamp"]
        parts, summary, _ = module.temporal_splits(orders)
        self.assertNotIn(149, parts["train"])
        self.assertEqual(orders.loc[149, "order_purchase_timestamp"], pd.Timestamp(summary["validation"]["start"]))

    def test_serialized_student_matches_sklearn_float32_traversal(self):
        from sklearn.tree import DecisionTreeRegressor
        random = np.random.default_rng(23)
        x = random.normal(size=(200, len(module.FEATURES)))
        targets = 1 / (1 + np.exp(-x[:, 0]))
        student = DecisionTreeRegressor(max_depth=4, min_samples_leaf=8, random_state=23).fit(x, targets)
        model = module.serialize_student(student, .3)
        json.dumps(model, allow_nan=False)
        np.testing.assert_allclose(module.predict_student(model, x), student.predict(x), rtol=0, atol=1e-12)
        # Also test exact sklearn split positions, where float32 conversion matters.
        edge = x[:1].copy()
        edge[0, model["nodes"][0]["featureIndex"]] = model["nodes"][0]["threshold"]
        np.testing.assert_allclose(module.predict_student(model, edge), student.predict(edge), rtol=0, atol=1e-12)

    def test_metrics_have_actual_counts_and_probability_error(self):
        y, p = np.asarray([1, 1, 0, 0]), np.asarray([.9, .4, .8, .1])
        result = module.metrics(y, p, .5)
        self.assertEqual([result[k] for k in ["tp", "fp", "tn", "fn"]], [1, 1, 1, 1])
        self.assertEqual(result["f1"], .5)
        self.assertAlmostEqual(result["brier"], (.01 + .36 + .64 + .01) / 4)

    def test_duplicate_order_items_are_rejected(self):
        items = pd.DataFrame([{"order_id": "a", "order_item_id": 1, "seller_id": "one", "price": 1, "freight_value": 1}] * 2)
        orders = pd.DataFrame([{"order_id": "a"}])
        with self.assertRaisesRegex(ValueError, "Duplicate original order-item"):
            module.prepare_orders(orders, items)

    def test_additive_serialization_preserves_signed_residuals_and_float32_predictions(self):
        from sklearn.ensemble import GradientBoostingRegressor
        random = np.random.default_rng(7)
        x = random.normal(size=(300, len(module.STUDENT_FEATURES)))
        targets = 1 / (1 + np.exp(-x[:, 0] + .3 * x[:, 2]))
        fitted = GradientBoostingRegressor(n_estimators=12, max_depth=2, learning_rate=.05, random_state=7).fit(x, targets)
        model = module.serialize_ensemble(fitted, 1.2, .4)
        self.assertEqual(model["featureNames"], module.FEATURES[2:] + module.PHYSICAL_FEATURES)
        self.assertNotIn("orderValue", model["featureNames"])
        self.assertNotIn("freightValue", model["featureNames"])
        self.assertTrue(any(node.get("value", 0) < 0 for tree in model["trees"] for node in tree["nodes"]))
        np.testing.assert_allclose(module.predict_student(model, x), np.clip(fitted.predict(x) * 1.2, 0, 1), rtol=0, atol=1e-12)
        json.dumps(model, allow_nan=False)

    def test_inner_calibration_and_time_oof_never_train_on_unavailable_own_labels(self):
        start = pd.Timestamp("2020-01-01")
        orders = pd.DataFrame([prepared_order(index, start + pd.Timedelta(days=index),
            start + pd.Timedelta(days=index + (2 if index % 2 == 0 else 8)),
            start + pd.Timedelta(days=index + 5)) for index in range(1000)])
        partitions, _, _ = module.temporal_splits(orders)
        fit, calibration, boundary = module.inner_partitions(orders, partitions["train"])
        self.assertEqual(np.intersect1d(fit, calibration).size, 0)
        self.assertTrue((orders.loc[fit, "order_purchase_timestamp"] < boundary).all())
        self.assertTrue((orders.loc[fit, "order_delivered_customer_date"] < boundary).all())
        self.assertTrue((orders.loc[calibration, "order_purchase_timestamp"] >= boundary).all())
        from threadpoolctl import threadpool_limits
        with threadpool_limits(limits=2):
            targets, folds = module.temporal_oof_targets(orders, module.causal_features(orders), partitions["train"], fit)
        self.assertTrue(np.isnan(targets[calibration]).all())
        self.assertTrue(np.isnan(targets[partitions["validation"]]).all())
        self.assertTrue(np.isnan(targets[partitions["test"]]).all())
        self.assertGreater(np.isfinite(targets[fit]).sum(), 0)
        for fold in folds:
            self.assertLess(pd.Timestamp(fold["latestFitLabelAt"]), pd.Timestamp(fold["start"]))

    def test_fixed_precision_policy_abstains_when_the_constant_cannot_meet_it(self):
        labels = np.asarray([0] * 100 + [1] * 20)
        probabilities = np.asarray([.2] * 100 + [.8] * 20)
        threshold = module.constrained_threshold(labels, probabilities)
        report = module.metrics(labels, probabilities, threshold)
        self.assertGreaterEqual(report["precision"], .2)
        self.assertLessEqual(report["falsePositiveRate"], .05)
        self.assertEqual(module.constrained_threshold(labels, np.full(len(labels), .2)), 1.)
        disabled = module.metrics(labels, np.ones(len(labels)), 1.)
        self.assertEqual(disabled["tp"], 0)
        self.assertEqual(disabled["fp"], 0)
        self.assertEqual(disabled["recall"], 0.)

    def test_paired_bootstrap_resamples_dates_and_frozen_gates_do_not_require_test_search(self):
        labels = np.asarray([0, 1] * 30)
        dates = np.repeat(np.asarray(["day-" + str(index) for index in range(6)]), 10)
        probabilities = {"student": .1 + .8 * labels, "baseline": np.full(len(labels), .5), "previousStudent": .8 - .6 * labels}
        result = module.paired_block_bootstrap(labels, dates, probabilities, repeats=30)
        self.assertEqual(result["dateBlocks"], 6)
        self.assertEqual(result["requestedReplicates"], 30)
        self.assertLess(result["comparisons"]["baseline"]["brier"]["upper"], 0)
        self.assertGreater(result["comparisons"]["previousStudent"]["rocAuc"]["lower"], 0)
        student = {"brier": .01, "rocAuc": .9, "prAuc": .8}
        baseline = {"brier": .1, "rocAuc": .5, "prAuc": .2}
        old = {"brier": .15, "rocAuc": .6, "prAuc": .3}
        eligible = module.deployment_eligibility({"student": student, "baseline": baseline}, {"student": student, "baseline": baseline}, old, old, result, [1000, 1000])
        self.assertTrue(eligible["strict"]["eligible"])
        self.assertTrue(eligible["assistive"]["eligible"])
        self.assertFalse(eligible["campusCreditEligible"])

    def test_physical_joins_drop_missing_measurements_and_coordinates_without_rebuilding_history(self):
        orders = pd.DataFrame([prepared_order(index, f"2020-01-{1+index*2:02d}", f"2020-01-{2+index*2:02d}", f"2020-01-{3+index*2:02d}") for index in range(4)])
        orders["customer_id"] = ["c0", "c1", "c2", "c3"]
        orders["sellerId"] = "seller-a"
        items = pd.DataFrame({"order_id": ["0", "1", "2", "3"], "product_id": ["p", "missing", "p", "p"]})
        products = pd.DataFrame({"product_id": ["p", "missing"], "product_weight_g": [1000, 0], "product_length_cm": [10, 10], "product_height_cm": [20, 20], "product_width_cm": [30, 30]})
        customers = pd.DataFrame({"customer_id": ["c0", "c1", "c2", "c3"], "customer_zip_code_prefix": ["20000", "20000", "99999", "20000"], "customer_state": ["RJ", "SP", "SP", "SP"]})
        sellers = pd.DataFrame({"seller_id": ["seller-a"], "seller_zip_code_prefix": ["10000"], "seller_state": ["SP"]})
        geo = pd.DataFrame({"geolocation_zip_code_prefix": ["10000", "20000"], "geolocation_lat": [0., 0.], "geolocation_lng": [0., 1.]})
        original_features = module.causal_features(orders)
        complete, enriched, excluded = module.add_physical_features(orders, original_features, items, products, customers, sellers, geo)
        self.assertEqual(complete["order_id"].tolist(), ["0", "3"])
        self.assertEqual(excluded["missingOrInvalidProductMeasurements"], 1)
        self.assertEqual(excluded["missingPostalCoordinates"], 1)
        np.testing.assert_array_equal(enriched[:, :len(module.FEATURES)], original_features[[0, 3]])
        self.assertEqual(enriched[-1, module.FEATURES.index("sellerCompletedCount")], 3.)
        np.testing.assert_allclose(enriched[0, -5:-2], [1., 6., 30.])
        self.assertEqual(enriched[0, -2], 0.)
        self.assertEqual(enriched[-1, -2], 1.)
        self.assertAlmostEqual(enriched[0, -1], 111.1950802335, places=6)

    def test_fixed_original_time_boundaries_do_not_move_after_covariate_filtering(self):
        start = pd.Timestamp("2020-01-01")
        orders = pd.DataFrame([prepared_order(index, start + pd.Timedelta(days=index), start + pd.Timedelta(days=index + (2 if index % 2 == 0 else 8)), start + pd.Timedelta(days=index + 5)) for index in range(500)])
        fixed = [start + pd.Timedelta(days=300), start + pd.Timedelta(days=400)]
        original, _, _ = module.temporal_splits(orders, fixed)
        filtered = orders.loc[orders.index % 3 != 0].reset_index(drop=True)
        parts, summary, _ = module.temporal_splits(filtered, fixed)
        self.assertEqual(summary["train"]["labelCutoff"], fixed[0].isoformat())
        self.assertEqual(summary["validation"]["labelCutoff"], fixed[1].isoformat())
        self.assertTrue((filtered.loc[parts["validation"], "order_purchase_timestamp"] >= fixed[0]).all())
        self.assertTrue((filtered.loc[parts["test"], "order_purchase_timestamp"] >= fixed[1]).all())
        self.assertLess(len(parts["train"]), len(original["train"]))


if __name__ == "__main__":
    unittest.main()
