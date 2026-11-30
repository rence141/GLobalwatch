# Development requirements

The authoritative product specification and mandatory guardrails are in
[the roadmap](../roadmap/roadmap.md). Keep that supplied roadmap intact; track
implementation progress in separate audit/status documents.

- Build independent situational awareness and preparedness tools. Do not restore
  game-time acceleration, fictional emergencies, synthetic traffic or invented statistics.
- Keep reference geography, observations, forecasts, estimates, historical data
  and unverified reports explicitly distinguishable.
- Provider adapters belong behind the central registry. Record source, attribution,
  category, observation timestamp when available, retrieval timestamp and limitations.
- Unknown observation times stay unknown. Retrieval times, device time, missing
  signals and successful HTTP requests do not establish current conditions or safety.
- Use official Philippine geographic standards and validate extents/labels against
  authoritative sources before claiming compliance. Never guess a maritime extent.
- Preserve original downloaded assets. Put derived outputs in `assets/derived/`,
  include hashes/change records and hold distribution until rights are established.
- Do not add paid services without explicit approval. Keep provider credentials on
  the server; a client configuration file is not a secret store.
- Introduce backend services when protected credentials, centralized ingestion or
  provider restrictions require them, even before the infrastructure roadmap phase.
- Keep operational records and personal information out of public client artifacts.
- Handle provider/storage failures visibly. Cached or stale references must be labeled.
- Test each changed module before declaring it complete. Run build/lint, appropriate
  module tests and browser smoke checks. Do not treat a previous roadmap's phase
  completion as evidence of satisfying the revised requirements.
- Keep mobile and keyboard interaction usable. Do not imply government affiliation,
  official dispatch authority, or replacement of official warnings/professional assessments.
