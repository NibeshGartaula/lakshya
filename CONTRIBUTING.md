# Contributing to Lakshya

Thank you for helping make Lakshya better for students.

## How to contribute
1. Fork this repository and create a new branch for your change.
2. Keep changes small, clear, and focused on one thing.
3. Follow the project's technical choices: plain HTML, CSS, and JavaScript (ES modules) with no build step unless clearly justified.
4. Keep the interface simple, readable for students who are not fluent in English, and usable offline on low-memory phones.
5. Never add tracking, ads, analytics, servers, or copyrighted past question papers.
6. Run the tests locally before opening a pull request.

## Checking and correcting GPA grading tables
All grading scales live in `data/grading-scales.json`. If you find an error in a scale or want to add a university or country (such as Pokhara University or Kathmandu University):
1. Open an issue using the **Grading Table Correction** template.
2. Include a link to the official board or university grading document.
3. Only set `"verified": true` after checking the numbers directly against the official source.

## Commit style
Use short, plain commit messages that explain what changed (for example: `Add AD to BS lookup table tests`).

## Reporting issues
Use the GitHub issue templates for bug reports, feature requests, and grading table corrections.
