"""Exact data-only SQL conversion regression tests. No database or account access."""
import importlib.util
import json
import pathlib
import unittest

spec = importlib.util.spec_from_file_location("converter", pathlib.Path(__file__).with_name("mrbs-sql-to-json.py"))
converter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(converter)


class ConverterTests(unittest.TestCase):
    def test_exact_metadata_across_json_boundary(self):
        text = """CREATE TABLE `mrbs_room` (
`id` int,
`Flag` tinyint,
`Asset` bigint,
`Rate` decimal(20,2),
`Note` text,
`Blank` int
) ENGINE=InnoDB;
INSERT INTO `mrbs_room` VALUES (1,0,9007199254740993,1234567890123456.50,'semi; quote\\\' and \\n newline',NULL);
CREATE TABLE `mrbs_users` (`password` text) ENGINE=InnoDB;
INSERT INTO `mrbs_users` VALUES ('never copy');
"""
        row = json.loads(json.dumps(converter.convert(text)))["rooms"][0]
        self.assertEqual(row, {"id": 1, "Flag": 0, "Asset": "9007199254740993", "Rate": "1234567890123456.50", "Note": "semi; quote' and \n newline", "Blank": None})
        self.assertEqual(set(converter.convert(text)), {"areas", "rooms", "entries", "repeats"})

    def test_only_literal_values_accepted(self):
        for value in ["CURRENT_TIMESTAMP()", "1+1", "(SELECT password FROM mrbs_users)"]:
            with self.assertRaises(ValueError):
                list(converter.rows("(" + value + ")"))


if __name__ == "__main__":
    unittest.main()
