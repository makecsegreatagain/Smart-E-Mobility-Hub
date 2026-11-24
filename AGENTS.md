
# Smart E-Mobility Hub

## 1. Project Overview

This is a university Software Engineering project
developing a Smart E-Mobility Hub management system.

## 2. Project Structure

- docs/requirements: Software requirements
- docs/diagrams: Official UML diagrams
- docs/architecture: System architecture
- frontend: User and Operator interfaces
- backend: APIs and business logic
- database: Schema, migrations, and seed data
- tests: Unit and integration tests

## 3. Official UML Diagrams

The official UML specification contains:

- 20 Sequence Diagrams (SD01-SD20)
- 13 Activity Diagrams (AD01-AD13)

The official diagrams are located at:

docs/diagrams/puml/

Supporting documentation:

- docs/diagrams/README_VI.md
- docs/diagrams/docs/traceability.csv
- docs/diagrams/docs/diagram_index.json

The previous collection of 26 draw.io diagrams
is obsolete and must not be used.

## 4. Sources of Truth

Before implementing a feature:

1. Read the relevant software requirements.
2. Identify the related User Stories and
   Functional Requirements.
3. Consult the official UML diagrams.
4. Check the requirement-to-diagram traceability.
5. Report any missing or conflicting information.

Requirements take precedence over diagrams
when inconsistencies are discovered.
Do not silently resolve contradictions.

## 5. Architecture Rules

- Separate frontend, backend, and database.
- Keep business logic independent from the UI.
- Use clear API contracts.
- Validate inputs and handle errors.
- Preserve data consistency.
- Avoid duplicated business logic.
- Follow the approved technology stack.

Do not introduce new technologies without approval.

## 6. Development Workflow

Before coding:
- Analyze the requirements.
- Identify affected modules.
- Propose an implementation plan.
- Explain dependencies and assumptions.

During coding:
- Implement only the approved scope.
- Follow the official UML specifications.
- Use English for identifiers and comments.
- Keep code modular and maintainable.
- Write appropriate automated tests.

After coding:
- Run relevant tests.
- Explain changes in Vietnamese.
- List modified files.
- Report test results and remaining issues.

## 7. Restrictions

- Do not invent unsupported requirements.
- Do not modify approved requirements or diagrams.
- Do not delete files without approval.
- Do not push or merge Git branches automatically.
- Do not commit secrets or credentials.
- Do not make unrelated changes.

## 8. Git Workflow

Development branch: wyghost

Keep the main branch unchanged.

All implementation work must be reviewed
before committing or pushing.
