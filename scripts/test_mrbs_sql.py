import importlib.util
import pathlib
import unittest

path = pathlib.Path(__file__).with_name('mrbs-sql-to-json.py')
spec = importlib.util.spec_from_file_location('converter', path)
converter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(converter)


class DumpDataTests(unittest.TestCase):
    def test_multiline_and_escaped_values_ignore_accounts_and_statements(self):
        data = converter.convert("""
CREATE TABLE `mrbs_entry` (
 `id` int,
 `name` text,
 `description` text
) ENGINE=InnoDB;
INSERT INTO `mrbs_entry` VALUES
(1,'Staff\\'s drawing; sample','line 1\\nline 2'),
(2,'SQL ''quote''',NULL);
DROP TABLE users;
INSERT INTO `mrbs_users` VALUES (1,'do not copy','password');
""")
        self.assertEqual(len(data['entries']), 2)
        self.assertEqual(data['entries'][0]['name'], "Staff's drawing; sample")
        self.assertEqual(data['entries'][0]['description'], 'line 1\nline 2')
        self.assertEqual(data['entries'][1]['name'], "SQL 'quote'")
        self.assertNotIn('users', data)

    def test_expressions_are_rejected(self):
        with self.assertRaises(ValueError):
            list(converter.rows("(1,LOAD_FILE('/secret'))"))


if __name__ == '__main__':
    unittest.main()
