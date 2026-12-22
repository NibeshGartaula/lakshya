# Backup File Format

Lakshya stores all student data locally on the device in IndexedDB. **Export backup** creates a single JSON file containing a complete snapshot of that data so the student can restore it later or move it to another device.

## Top-level structure

```json
{
  "app": "lakshya",
  "schemaVersion": 1,
  "exportedAt": "2026-12-22T05:36:18.000Z",
  "data": {
    "settings": {},
    "subjects": [],
    "backSubjects": [],
    "timetable": [],
    "attendance": {},
    "assignments": [],
    "syllabus": [],
    "extraTopics": [],
    "focusSessions": [],
    "studyMinutesByDay": {},
    "flashcardDecks": [],
    "importantQuestions": [],
    "marks": [],
    "exams": [],
    "scholarships": [],
    "habits": [],
    "notes": [],
    "pastPapers": []
  }
}
```

## Validation rules on import
1. The file must be valid JSON.
2. `app` must equal `"lakshya"`.
3. `schemaVersion` must be a supported integer version.
4. `data` must be a plain object containing the expected store keys.
5. Before replacing existing device data, the app asks the student for confirmation and shows a clear error message if validation fails.

*This document will be expanded as the storage layer and each feature store are finalized.*
