---
kind: repo
title: course-planner-db
url: null
trust: verified
meta: { "languages": { "Python": 58, "HTML": 22, "SQL": 17, "Dockerfile": 3 }, "studentCommits": 47, "totalCommits": 118, "commitShare": 0.4, "stars": 0 }
---

# course-planner-db

Final project for CPSC 437 (Database Systems), Fall 2025. A web app for browsing a course catalog, saving courses to a semester plan, and checking prerequisites and time conflicts. Built on PostgreSQL with a Flask front end.

Team: rdunmore, mkoh, tvalenz. Final grade: A-.

This was a class project. It runs locally and was demoed in section. It has not been deployed and has no users.

## Features

- Search courses by subject, number, title keyword, instructor, or meeting day.
- Course detail page with sections, meeting times, and prerequisites.
- Save courses to a plan for a given semester.
- Warns about time conflicts between saved sections.
- Warns when a saved course has a prerequisite that isn't in an earlier plan.
- Simple reports page: most-saved courses, most common conflicts.
- Accounts with hashed passwords (werkzeug).

## Setup

Requires Docker and Docker Compose.

```
git clone <repo>
cd course-planner-db
cp .env.example .env
docker compose up --build
```

Then load the sample data:

```
docker compose exec web python scripts/load_catalog.py data/catalog_sample.json
```

The app runs at http://localhost:5000. The sample catalog is the anonymized course data the course staff provided (about 2,400 courses, 3,900 sections).

To run tests:

```
docker compose exec web pytest
```

## Schema

Nine tables. The ER diagram is in `docs/er_diagram.png`.

- `department`, `course`, `section`, `meeting`, `instructor`, `section_instructor`
- `prerequisite` (course_id, prereq_course_id, group_id), where rows with the same group_id are OR'd and different groups are AND'd
- `app_user`, `plan_item` (user_id, section_id, term)

Everything is in 3NF except `course.search_text`, a denormalized column we added for keyword search (see Known issues).

## Queries and indexes

The interesting SQL is in `app/queries/`. A few that took the most work:

- **Time conflicts** (`conflicts.sql`): a self-join on `meeting` for a user's saved sections where days overlap and `start_a < end_b AND start_b < end_a`.
- **Prerequisite check** (`prereqs.sql`): for each saved course, finds prerequisite groups where none of the courses in the group appear in an earlier term of the user's plan. Uses `NOT EXISTS` with a correlated subquery.
- **Reports** (`reports.sql`): aggregates over `plan_item` with window functions for ranking.

Indexes we added after looking at `EXPLAIN ANALYZE`:

- `meeting (section_id)` and `section (course_id)`, since the conflict query was doing sequential scans. It went from about 180 ms to 9 ms on the sample data.
- `plan_item (user_id, term)`.
- A trigram index on `course.search_text` (pg_trgm) for keyword search.

## Who did what

- **rdunmore:** schema design and migrations, the query layer in `app/queries/` (search, conflicts, prerequisites, reports), the indexes and the `EXPLAIN ANALYZE` writeup in `docs/performance.md`. 47 commits.
- **mkoh:** Flask routes and Jinja templates, CSS, the plan page.
- **tvalenz:** catalog loader script, accounts and login, Docker setup.

We split the writeup three ways.

## Testing

12 pytest tests. Most cover the query layer: conflicts (overlapping, adjacent, different days), prerequisites (single, OR group, AND of groups), and search. There are no tests for the routes or templates.

## Known issues

- No pagination. Searching a common keyword returns hundreds of rows on one page.
- `search_text` has to be rebuilt by hand if course titles change. We meant to use a trigger and ran out of time.
- Cross-listed courses show up twice in search.
- No rate limiting or lockout on login.
- The prerequisite check doesn't understand "or permission of instructor," which is in a lot of course descriptions.
- Only tested on Chrome.

## Changelog

- **2025-12-09:** Final submission. Reports page, performance writeup, README.
- **2025-11-25:** Trigram search index, conflict query optimization.
- **2025-11-12:** Prerequisite check working for OR groups.
- **2025-10-29:** Plan page and conflict warnings.
- **2025-10-15:** Schema v2 after TA feedback (split `meeting` out of `section`).
- **2025-10-03:** Initial schema and loader.
