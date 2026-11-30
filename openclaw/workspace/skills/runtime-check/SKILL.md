---
name: runtime-check
description: Extract the role and location from Unchud's synthetic runtime-check fixture.
---

Use the supplied fixture as the only evidence. Return a JSON object with the exact string keys `title` and `location`. Do not invoke tools or access files, networks, credentials, or applicant data. If a field is absent, report uncertainty instead of inventing it.

For «Data Engineer in Boston», return `{"title":"Data Engineer","location":"Boston"}`.
