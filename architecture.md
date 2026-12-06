# Ward Meeting OS

## Architecture & Design Document

### Version 0.2 (Draft)

> This document holds the long-term vision and design principles.
> See the [migration guide](docs/tanstack-start-migration.md) for the
> current application setup and deployment checks. Earlier decisions
> are recorded in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## 1. Vision

### Purpose

Ward Meeting OS is a planning, preparation, collaboration, publication,
and historical record system for meetings held within a ward of The
Church of Jesus Christ of Latter-day Saints.

The application is designed to reduce duplicated effort, improve
coordination, simplify conducting meetings, and automatically generate
public-facing meeting information from the same planning data.

The system should scale from a single ward to many wards without
changing the application's source code.

## 2. Design Principles

### Single Source of Truth

Information should only be entered once and reused everywhere.

### Views Instead of Duplicate Data

The same meeting data is rendered into different views (Planning,
Conducting, Public) without duplication.

### Meetings Drive Everything

Meetings are the core object. People, callings, planning, publication,
and history all support meetings.

### Supabase Stores Data

Supabase (Postgres) is the system of record, with row-level security
enforced on every table. TanStack Start provides the user experience and
application logic.

## 3. Core Entities

-   Ward
-   People
-   Callings
-   Meeting Types
-   Meetings
-   Templates
-   Meeting Sections
-   Meeting Elements
-   Planning Sources

### Planning Sources

Examples include: - Music Planning - Speaker Planning - Rotational
Assignments - Prayer History - Agenda Items - Announcements

## 4. Meeting Lifecycle

``` text
Template
   ↓
Planning
   ↓
Review
   ↓
Ready
   ↓
Live
   ↓
Archived
```

## 5. Meeting Views

### Planning View

Leadership-only workspace for building the meeting.

### Conducting View

A guided script for the conductor with prompts, timing, and notes.

### Public View

A simplified meeting program containing only public information.

### Printable Views

-   Conducting Sheet
-   Bulletin
-   Minutes
-   Reports

## 6. Meeting Types

### Sacrament Meeting

Presentation-oriented meeting with: - Planning View - Conducting View -
Public View

Planning includes speakers, music, prayers, ward business,
announcements, and recognitions.

### Bishopric Meeting

Collaborative working meeting supporting: - Agenda - Minutes - Action
Items - Calling discussions - Calendar review - Future planning

### Ward Council

Collaborative planning meeting with assignments and minutes.

### Youth Council

Collaborative planning meeting.

## 7. Permissions

Current implementation (reworked 2026-10-04 — no stored "role" of any
kind anymore; see `PROJECT_CONTEXT.md`'s Architecture section for the
full history of how this replaced `profiles.role`):

-   Access is granted per-**calling**, not per-role. A `calling_features`
    many-to-many table says which of ~58 granular capabilities each
    calling grants (one row per meeting type × action — viewing,
    planning, template creation, agenda items, notes — plus Sacrament
    Meeting extras like music/conducting/RABNM, every standalone tool,
    and one feature per Table Admin table). A person's access is the
    union of every feature granted by any *active* calling they
    currently hold, computed fresh on every request, never cached.
-   There is no "admin" or "Bishopric" flag that bypasses this — an
    admin's calling simply holds every feature they need (all 20
    meeting-type features, every `table_admin_*` key, etc.), the same
    mechanism as anyone else. Bishop succession (reassigning a calling
    flagged `requires_self_handoff`, restricted to whoever currently
    holds it) is the one access rule still tied to a specific calling
    rather than a feature grant.
-   Invited Participants: Submit agenda items (built, 2026-09-05/09 —
    login + calling-based, gated on that meeting type's own
    `<type>_agenda_items` feature or the calling-based
    `meeting_type_members` mapping; not the originally-planned
    share-token, no-login view).
-   Ward Members: View published meetings only, unauthenticated.

## 8. Dynamic Content

Rotational assignments populate meetings automatically but may be
overridden for a single meeting without changing the rotation schedule.

## 9. Action Items

Working meetings produce actionable follow-up tasks with: - Assigned
person - Due date - Status

## 10. Publication Model

Private planning data is rendered into public routes gated by row-level
security: narrow anon-access policies expose only records already
filtered to what's meant to be public (e.g. `confirmed = true`,
`status = 'published'`), matching what the public UI filters to
client-side. Meeting-specific obscured/share-token URLs (security
through an unguessable link) remain the planned model for the
not-yet-built invited-participant agenda views, but are not how the
public meeting program itself is protected today.

## 11. Technology Stack

-   TanStack Start and Router for server rendering, routing, and server functions
-   TanStack Query for shared server state, cache invalidation, and optimistic updates
-   TanStack Table and Virtual for planning grids
-   TypeScript
-   Tailwind CSS
-   Supabase (Postgres + Auth)
-   GitHub
-   Vercel

## 12. Long-Term Vision

Future modules may include:

-   Calling Planning
-   Ministering
-   Budget Requests
-   Activity Planning
-   Interview Scheduling
-   Reports
-   Stake Support
-   Multi-Ward Management

## 13. Core User Stories

-   As a bishopric counselor, I want a complete conducting view that
    guides me through the meeting.
-   As an executive secretary, I want to prepare agendas quickly and
    collect agenda items throughout the week.
-   As a ward clerk, I want to record minutes and action items during
    leadership meetings.
-   As a music coordinator, I want long-term planning to automatically
    populate future meetings.
-   As a ward member, I want to access a simple public meeting program
    without authentication.

## 14. Guiding Philosophy

The application should always answer:

1.  What meeting are we preparing?
2.  What still needs to happen?
3.  What should each participant see?
4.  What historical record should remain?

------------------------------------------------------------------------

**Living Document**

This document is intended to evolve as the application grows and should
be maintained under version control.
