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
        self.assertEqual(skill_gap(["React JS", "Node-JS"], ["react.js", "Node.js"]).coverage_pct, 100)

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
        mismatch = match_internships({"skills": ["Python"], "degree": "M.Sc"}, [listing])
        unknown = match_internships({"skills": ["Python"]}, [listing])[0]
        extracted = match_internships({"skills": ["Python"], "resumeParsed": {"education": [{"degree": "B.Tech"}]}}, [listing])[0]
        self.assertEqual(matching.score, 100)
        self.assertEqual(mismatch, [])
        self.assertIn("degree information is missing", unknown.rationale)
        self.assertIn("verify extracted details", extracted.rationale)
        self.assertEqual(match_internships({"degree": "B.Tech"}, [{"_id": "legacy"}])[0].score, 0)

    def test_eligibility_unknown_and_conflicting_resume_are_not_excluded(self):
        listing = {"_id": "role", "eligibility": {
            "degrees": ["B.Tech"], "branches": ["Computer Science"], "minCGPA": 8, "graduationYears": [2027]
        }}
        self.assertEqual(len(match_internships({}, [listing])), 1)
        self.assertEqual(match_internships({"degree": "B.Sc"}, [listing]), [])
        self.assertEqual(match_internships({"branch": "Mechanical"}, [listing]), [])
        self.assertEqual(match_internships({"graduationYear": 2026}, [listing]), [])
        profile = {"degree": "B.Sc", "branch": "Mechanical", "cgpa": 7, "graduationYear": 2026,
                   "resumeParsed": {"education": [{"degree": "B.Tech", "branch": "CSE", "grade": "CGPA: 8.5/10", "year": 2027}]}}
        result = match_internships(profile, [listing])[0]
        self.assertIn("verify extracted details", result.rationale)
        self.assertEqual(result.score, 100)
        profile["resumeParsed"]["education"][0]["grade"] = "CGPA: 8.5"
        self.assertIn("CGPA", match_internships(profile, [listing])[0].rationale)

    def test_weighting_and_excluded_resume_skills_in_project_evidence(self):
        listing = {"_id": "role", "title": "React developer", "requiredSkills": ["React", "Docker"],
                   "preferredSkills": ["Python"], "mode": "remote"}
        student = {"skills": ["React"], "ignoredResumeSkills": ["React.js"],
                   "resumeParsed": {"projects": [{"description": "React"}]}, "preferredModes": ["remote"]}
        result = match_internships(student, [listing])[0]
        self.assertEqual(result.score, 44.44)
        self.assertNotIn("experience/project", result.rationale)
        student["manualSkills"] = [{"name": "React"}]
        self.assertIn("experience/project", match_internships(student, [listing])[0].rationale)
        stronger = {"skills": ["React", "Docker", "Python"], "preferredModes": ["remote"]}
        self.assertGreater(match_internships(stronger, [listing])[0].score, result.score)


if __name__ == "__main__":
    unittest.main()
