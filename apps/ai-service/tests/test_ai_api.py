import os
import unittest
from unittest.mock import AsyncMock, patch

import fitz
from fastapi.testclient import TestClient

from app.main import app


class AiApiTests(unittest.TestCase):
    def test_authenticated_pdf_analysis_and_match(self):
        document = fitz.open()
        page = document.new_page()
        page.insert_text((72, 72), "Skills\nPython, React\nProjects\nBuilt a Python API")
        content = document.tobytes()
        document.close()
        with patch.dict(os.environ, {"LUMORA_AI_INTERNAL_API_KEY": "test-key"}), \
                patch("app.services.resume_parser._download", new=AsyncMock(return_value=content)):
            client = TestClient(app)
            payload = {"resume_url": "https://api.cloudinary.com/test.pdf", "student_id": "student"}
            self.assertEqual(client.post("/ai/parse-resume", json=payload).status_code, 401)
            response = client.post("/ai/parse-resume", json=payload, headers={"x-internal-api-key": "test-key"})
            self.assertEqual(response.status_code, 200)
            parsed = response.json()
            self.assertEqual(parsed["skills"], ["python", "react"])
            self.assertEqual(parsed["projects"][0]["description"], "Built a Python API")
            matched = client.post("/ai/match", headers={"x-internal-api-key": "test-key"}, json={
                "student": {"skills": parsed["skills"]},
                "internships": [{"_id": "real-id", "requiredSkills": ["Python", "Docker"]}],
            })
            self.assertEqual(matched.status_code, 200)
            self.assertEqual(matched.json()[0]["score"], 50)
            self.assertEqual(matched.json()[0]["missing_skills"], ["docker"])


if __name__ == "__main__":
    unittest.main()
