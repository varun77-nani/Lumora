import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
import fitz

from app.services.resume_parser import _allowed_hosts, _download, _extract_text, _parse_text, analyze_text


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


class ResumeExtractionTests(unittest.TestCase):
    def test_local_spacy_extracts_source_entities(self):
        text = "Jane Smith\nEducation\nStanford University\nExperience\nWorked at Microsoft\nCertifications\nMicrosoft certification in 2024"
        with patch.dict(os.environ, {"LUMORA_NLP_PROVIDER": "spacy", "LUMORA_NLP_MODEL": "en_core_web_sm"}):
            result = analyze_text(text)
        self.assertEqual(result.analysis_method, "spacy")
        self.assertEqual(result.full_name, "Jane Smith")
        self.assertEqual(result.education[0].institution, "Stanford University")
        self.assertEqual(result.experience[0].company, "Microsoft")
        self.assertEqual(result.certifications[0].name, "Microsoft certification in 2024")
        self.assertIsNone(result.certifications[0].issuer)
        self.assertIsNone(result.certifications[0].date)
        self.assertIsNone(result.education[0].degree)
        self.assertEqual(result.analysis_warnings, [])

    def test_missing_model_reports_rule_fallback_and_invalid_provider_fails(self):
        with patch.dict(os.environ, {"LUMORA_NLP_PROVIDER": "spacy"}), \
                patch("app.services.resume_parser._load_nlp", side_effect=OSError("model missing")):
            result = analyze_text("Skills\nPython")
        self.assertEqual(result.analysis_method, "rules")
        self.assertEqual(result.skills, ["python"])
        self.assertTrue(result.analysis_warnings)
        with patch.dict(os.environ, {"LUMORA_NLP_PROVIDER": "invalid"}), self.assertRaises(HTTPException):
            analyze_text("Skills\nPython")

    def test_extracts_pdf_text_and_structures_only_present_sections(self):
        document = fitz.open()
        page = document.new_page()
        page.insert_text((72, 72), "Name: Alex Example\nEmail: alex@example.test\nSkills\nReact.js, NodeJS, React\nEducation\nB.Tech\nGraduation year: 2024\nProjects\nBuilt a React dashboard\nCertifications\nCloud basics")
        content = document.tobytes()
        document.close()
        result = _parse_text(_extract_text(content))
        self.assertEqual(result.full_name, "Alex Example")
        self.assertEqual(result.email, "alex@example.test")
        self.assertEqual(result.skills, ["node.js", "react"])
        self.assertIsNone(result.education[0].year)
        self.assertEqual(result.education[1].year, 2024)
        self.assertEqual(result.projects[0].description, "Built a React dashboard")
        self.assertEqual(result.projects[0].technologies, ["react"])
        self.assertEqual(result.certifications[0].name, "Cloud basics")
        self.assertEqual(result.experience, [])
        self.assertIsNone(result.phone)

    def test_rejects_malformed_and_empty_pdf(self):
        with self.assertRaises(HTTPException):
            _extract_text(b"%PDF-not-a-pdf")
        document = fitz.open()
        document.new_page()
        content = document.tobytes()
        document.close()
        with self.assertRaises(HTTPException):
            _extract_text(content)

    def test_explicit_labels_preserve_organization_and_project_names(self):
        result = _parse_text("Education\nCollege: Example University\nBranch: Computing\nExperience\nCompany: Example Ltd\nRole: Developer\nDuration: 6 months\nProjects\nProject: Scheduler")
        self.assertEqual(result.education[0].institution, "Example University")
        self.assertEqual(result.education[1].branch, "Computing")
        self.assertEqual(result.experience[0].company, "Example Ltd")
        self.assertEqual(result.experience[1].role, "Developer")
        self.assertEqual(result.experience[2].duration, "6 months")
        self.assertEqual(result.projects[0].name, "Scheduler")


if __name__ == "__main__":
    unittest.main()
