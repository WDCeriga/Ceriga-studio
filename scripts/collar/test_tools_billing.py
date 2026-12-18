import unittest
from unittest.mock import patch
from asset_providers import OpenAITransport

class ProtectedTransportTests(unittest.TestCase):
    def test_no_accidental_direct_provider_access(self):
        with patch('requests.post', side_effect=AssertionError('No provider call permitted')):
            with self.assertRaisesRegex(ValueError, 'Protected photo tools'):
                OpenAITransport({'OPENAI_API_KEY': 'fixture'})

    def test_only_loopback_session_is_accepted(self):
        for url in ['https://example.invalid', 'http://localhost:1234/session', 'http://127.0.0.1:1234/x?escape=1']:
            with self.assertRaisesRegex(ValueError, 'Invalid protected'):
                OpenAITransport({'OPENAI_API_KEY': 'fixture', 'CERIGA_OPENAI_PROXY': url})
        transport = OpenAITransport({'OPENAI_API_KEY': 'placeholder', 'CERIGA_OPENAI_PROXY': 'http://127.0.0.1:1234/01234567-abcd'})
        self.assertEqual(transport.root, 'http://127.0.0.1:1234/01234567-abcd')

if __name__ == '__main__':
    unittest.main()
