import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.services.resume_parser import _allowed_hosts, _download


class ResumeParserHostTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_allowlist_includes_private_cloudinary_download_hosts(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(
                _allowed_hosts(),
                {"api.cloudinary.com", "res.cloudinary.com"},
            )

    async def test_custom_allowlist_replaces_defaults(self):
        with patch.dict(os.environ, {"LUMORA_AI_RESUME_ALLOWED_HOSTS": "files.example.com"}):
            self.assertEqual(_allowed_hosts(), {"files.example.com"})

    async def test_rejects_http_and_unconfigured_resume_hosts(self):
        for url in (
            "http://api.cloudinary.com/resume.pdf",
            "https://example.com/resume.pdf",
        ):
            with self.subTest(url=url), self.assertRaises(HTTPException) as raised:
                await _download(url)
            self.assertEqual(raised.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
