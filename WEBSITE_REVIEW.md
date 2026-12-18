# Estaya launch checklist

The November 2026 Estaya Business Plan with December updates informs the public copy. Sections 1–6 and 8–9 cover the program, funding, governance and milestones. The site distinguishes plans from verified outcomes.

## Owner decisions

| Area | Information to confirm |
| --- | --- |
| People | Directors and roles, authorized account for inquiry access, who checks each inbox and expected response time |
| Supply donors | Eligibility, product categories, expiration thresholds, geographic limits, restrictions on resale and pickup arrangements |
| Nonprofit partners | Required documentation, eligible regions, freight policy, review process and access approval criteria |
| Privacy | Effective date, consent, retention and deletion schedule across email, Google Forms, Firestore, account records and any linked spreadsheets |
| Public evidence | Board-approved documents, annual reports, dated results, partner stories and quotations with permission |

## Publishing

- The public impact page is linked from Home, About and the footer. Add approved data to src/config/publications.ts. List directors by name and role, link to public reports and policies, and supply a narrative, quote and attribution for each story. Omit patient details. Use consistent unit definitions for each reporting period and describe the counting method. Keep received donations, shipped units and fulfilled requests distinct.
- Check existing CMS overrides after load. Previously saved Firestore fields may replace source text. Check the privacy notice, founder details, donor restrictions and shipping terms in particular.
- Set PUBLIC_SITE_URL and PUBLIC_ALLOW_INDEX only for the verified production domain. Inspect canonical links, social previews, robots.txt and sitemap.xml. Admin pages stay out of the sitemap.

## Operations

1. Follow README.md for Firebase setup. Configure secrets in Firebase and GitHub settings. The deployment workflow reads extra public settings from GitHub repository variables. It tests the function locally but deploys only Hosting, Firestore and Storage. Deploy submitInquiry separately before enabling the matching public and server flags.
2. Test Google sign-in for the website editor on the production domain. Keep content editor permissions separate from access to private inquiries.
3. Review native form submissions in the Firebase console with authorized staff accounts. Monitor the Google Form and email inboxes separately when those channels are active. Apply the approved retention and deletion policy.
4. Verify production inquiry receipt, access, deletion, mail delivery with approved test data. Check keyboard navigation, zoom and screen-reader output. Keep private credentials out of chat and version control.

## Verification

The deployment workflow runs type checks, unit tests, emulator checks, a build and Chromium checks before deployment. The emulator suite covers validation, duplicate submissions, rate limiting, unauthorized reads, and unauthorized writes. Run the suite with Java 21 and the repository’s Node 22 target. Hosting rebuilds the site from source on deploy.
