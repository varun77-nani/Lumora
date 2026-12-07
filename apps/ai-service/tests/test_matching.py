import unittest

from app.services.matching import match_internships, skill_gap


class MatchingTests(unittest.TestCase):
    def test_skill_overlap_and_aliases_change_real_score(self):
        internship = {"_id": "role", "title": "Developer", "requiredSkills": ["React.js", "Docker"]}
        before = match_internships({"skills": ["React"]}, [internship])[0]
        after = match_internships({"skills": ["React", "Docker"]}, [internship])[0]
        self.assertEqual(before.matched_skills, ["react"])
        self.assertEqual(before.missing_skills, ["docker"])
        self.assertEqual(before.score, 50)
        self.assertEqual(after.score, 100)
        self.assertIn("1 of 2 required skills match", before.rationale)
        self.assertEqual(skill_gap(["React.js"], ["React", "Docker"]).gaps[0].name, "docker")

    def test_missing_data_does_not_create_a_perfect_match(self):
        result = match_internships({}, [{"_id": "role", "title": "Intern"}])[0]
        self.assertEqual(result.score, 0)
        self.assertIn("Not enough", result.rationale)

    def test_preferences_and_proven_ineligibility(self):
        internships = [
            {"_id": "remote", "mode": "remote", "requiredSkills": ["Python"]},
            {"_id": "onsite", "mode": "onsite", "requiredSkills": ["Python"]},
            {"_id": "ineligible", "eligibility": {"minCGPA": 9}, "requiredSkills": ["Python"]},
        ]
        results = match_internships({"skills": ["Python"], "cgpa": 8, "preferredModes": ["remote"]}, internships)
        self.assertEqual([item.internship_id for item in results], ["remote", "onsite"])
        self.assertGreater(results[0].score, results[1].score)

    def test_education_compatibility_and_unverified_resume(self):
        listing = {"_id": "role", "requiredSkills": ["Python"], "eligibility": {"degrees": ["B.Tech"]}}
        matching = match_internships({"skills": ["Python"], "degree": "Bachelor of Technology"}, [listing])[0]
        mismatch = match_internships({"skills": ["Python"], "degree": "M.Sc"}, [listing])[0]
        unknown = match_internships({"skills": ["Python"]}, [listing])[0]
        extracted = match_internships({"skills": ["Python"], "resumeParsed": {"education": [{"degree": "B.Tech"}]}}, [listing])[0]
        self.assertEqual(matching.score, 100)
        self.assertLess(mismatch.score, matching.score)
        self.assertIn("verify equivalence", mismatch.rationale)
        self.assertIn("degree information is missing", unknown.rationale)
        self.assertIn("verify in your profile", extracted.rationale)
        self.assertEqual(extracted.score, unknown.score)
        self.assertEqual(match_internships({"degree": "B.Tech"}, [{"_id": "legacy"}])[0].score, 0)


if __name__ == "__main__":
    unittest.main()
