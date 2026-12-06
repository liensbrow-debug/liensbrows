---
name: launch-review
description: Perform a pre-launch readiness review for Liens Brows without deploying or changing DNS.
disable-model-invocation: true
---
# Launch readiness review
Review production build, lint, type-check and automated tests; all public routes, navigation, forms and booking/contact links; mobile/tablet/desktop behavior; SEO title/description, canonical, sitemap, robots and structured data; image licensing, optimization, alt text and layout shift; accessibility and reduced motion; privacy/cookie disclosures and photo-upload consent if applicable; analytics and third-party scripts; environment variables and secret handling; hosting configuration, redirects and 404 behavior.
Do not publish, deploy, change DNS, modify live integrations or expose credentials.
Return a go/no-go checklist with blockers and owner approvals required.
