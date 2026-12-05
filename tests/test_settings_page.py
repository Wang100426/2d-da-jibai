import unittest

import app as game


class SettingsPageTests(unittest.TestCase):
    def test_settings_page_is_available_in_all_supported_languages(self):
        client = game.app.test_client()
        expected_titles = {
            "zh": "偏好设置",
            "en": "Preferences",
            "ja": "環境設定",
        }
        for language, title in expected_titles.items():
            with self.subTest(language=language):
                response = client.get(f"/settings?lang={language}")
                self.assertEqual(response.status_code, 200)
                self.assertIn(title.encode(), response.data)
                self.assertIn(b'id="glass-mode-toggle"', response.data)
                self.assertIn(b'id="volume-range"', response.data)
                self.assertIn(b'id="language-select"', response.data)


if __name__ == "__main__":
    unittest.main()
