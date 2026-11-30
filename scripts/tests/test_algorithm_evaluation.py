import importlib.util
import sys
import unittest
from pathlib import Path
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location("evaluation",Path(__file__).resolve().parents[1]/"evaluate-algorithms.py")
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class EvaluationTest(unittest.TestCase):
    def test_absent_real_outcomes_are_not_generated(self):
        result=module.evaluate({"datasetType":"REAL_REVIEWED_SNAPSHOTS","rows":[]})
        self.assertFalse(result["credit"]["available"]);self.assertFalse(result["risk"]["available"]);self.assertFalse(result["assistant"]["available"])
    def test_scenario_requires_explicit_separate_run(self):
        with self.assertRaises(ValueError):module.evaluate({"datasetType":"SCENARIO"})
        self.assertTrue(module.evaluate({"datasetType":"SCENARIO"},True)["scenarioOnly"])
    def test_hand_calculated_confusion_matrix(self):
        rows=[{"riskLabel":y,"predictions":{"rule":p}} for y,p in [(1,.9),(1,.4),(0,.8),(0,.1)]]
        result=module.classify(rows,"rule",.5)
        self.assertEqual(result["f1"],.5);self.assertEqual(result["falsePositiveRate"],.5)
    def test_invalid_probability_rejected(self):
        for value in [float("nan"),-1,2,True]:
            with self.assertRaises(ValueError):module.probability(value)
    def test_equal_decision_times_cannot_cross_folds(self):
        rows=[{"groupId":str(i),"observedAt":"2026-01-01T12:00:00","labelAvailableAt":"2026-01-01T13:00:00"} for i in range(20)]
        with self.assertRaises(ValueError):module.split(rows,"observedAt")
    def test_future_validation_label_is_rejected(self):
        rows=[{"groupId":str(i),"observedAt":f"2026-01-{i+1:02d}T12:00:00","labelAvailableAt":"2026-12-01T12:00:00"} for i in range(20)]
        with self.assertRaises(ValueError):module.split(rows,"observedAt")
    def test_credit_half_life_is_selected_only_on_validation(self):
        import datetime as dt
        rows=[]
        for i in range(40):
            when=dt.datetime(2025,1,1)+dt.timedelta(days=i);y=i%2
            rows.append({"groupId":str(i),"predictedAt":when.isoformat(),"labelAvailableAt":(when+dt.timedelta(hours=1)).isoformat(),
                "labelSource":"independent_review","creditOutcome":y,"predictions":{"fixed":.8,"noDecay":.5,"H30":.9 if y else .1,"H60":.7 if y else .3,"H90":.6 if y else .4}})
        result=module.evaluate({"datasetType":"SCENARIO","creditRows":rows},True)
        self.assertTrue(result["scenarioOnly"]);self.assertEqual(result["credit"]["selectedHalfLife"],30)
        self.assertAlmostEqual(result["credit"]["testBrier"]["H30"],.01)
if __name__=="__main__":unittest.main()
