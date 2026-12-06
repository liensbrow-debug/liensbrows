# LIENS BROWS — AI DEVELOPMENT STUDIO

## Project identity
- Brand: Liens Brows
- Website: https://liensbrows.nl
- Business: premium brow / beauty studio
- Objective: create an exceptional, conversion-focused, editorial-quality website for 2027.
- Preserve the existing brand identity, logo, colors, content, routes, integrations and business logic unless the owner explicitly approves a change.

## Non-negotiable workflow
1. Audit before editing. Inspect the repository, package scripts, routes, assets, current deployment setup and git status.
2. Never assume the framework. Detect it from package.json, lockfiles and source structure.
3. Before changing files, report the current state and propose a phased plan.
4. Create a git checkpoint/branch before substantial implementation. Never overwrite user work.
5. Keep changes scoped, reversible and incremental.
6. Do not deploy, publish, delete data, change DNS, alter payment/booking integrations, or introduce paid services without explicit approval.
7. Do not invent testimonials, awards, certifications, prices, treatments, availability, before/after results or customer statistics.
8. Do not use fake AI-generated client photos as real portfolio results. Label illustrative/demo imagery honestly.
9. Do not send customer data, photos or personal information to external AI services without explicit approval and an appropriate privacy review.

## Design direction
- Premium, modern, refined beauty editorial.
- Maintain the existing Liens Brows brand colors and visual identity; inspect the actual website and assets to establish exact values.
- Strong typography, intentional whitespace, polished photography, clear hierarchy and restrained motion.
- Avoid generic AI landing-page patterns, excessive gradients, random glassmorphism (the owner-approved frosted-glass menu bar is intentional), oversized rounded cards and unnecessary animations.
- The mobile experience is a first-class design target, not a compressed desktop layout.
- Use real, licensed, brand-appropriate brow photography. If assets are missing, create an asset sourcing plan rather than scraping copyrighted images.

## Engineering standards
- Follow the repository's existing framework and conventions.
- Prefer accessible semantic HTML, reusable components, typed interfaces and maintainable CSS.
- Keep dependencies minimal. Explain why a new dependency is needed before adding it.
- Optimize images, fonts, layout stability, loading and runtime performance.
- Respect reduced-motion preferences.
- Protect SEO metadata, canonical URLs, structured data and existing routes.
- Never expose API keys, tokens, credentials or private environment variables.

## AI brow visualization
Treat AI brow visualization as a product feature requiring a separate technical and privacy design.
Before implementation, establish:
- Whether it is a visual mockup, rules-based preview, or actual AI image transformation.
- Which provider/model is used and what it costs.
- Whether photos leave the device and where they are processed/stored.
- Consent, retention, deletion and image-use policies.
- Accuracy limitations: previews are illustrative, not guaranteed treatment outcomes.
Do not claim that a real AI feature exists until it is implemented and tested end-to-end.

## Definition of done
A task is complete only when:
- Relevant build, lint, type-check and tests pass (or unavailable scripts are documented).
- Responsive layouts are checked at mobile, tablet and desktop widths.
- Interactive elements work with keyboard and touch.
- No new console errors or broken routes are introduced.
- Accessibility basics, metadata and image performance are checked.
- The final report lists changed files, tests run, known limitations and any approvals still needed.

## Delegation
Use the specialized subagents for independent audits and reviews. Keep one main agent responsible for architecture, integration and final verification. Do not let multiple agents edit the same files concurrently.

## Project facts (static site)
- Static HTML/CSS/JS, no framework or build step; Netlify deploys the repo root from `main` via Git.
- Owner instructions in force: never touch dgbrows.com or the Netlify project lucent-druid-a29fc6; no fake reviews; no GGD/permit mentions; reply to the owner in Dutch.
- Everything in the repo root is published. This file, `.claude/`, `.mcp.json` and README-INSTALL.md are blocked in netlify.toml; keep it that way.
