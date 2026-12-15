# Data provenance and safety

## Demonstration data

The initial local database uses randomly generated fictional records for six demonstration centres and 96 fictional children. Centre locations are schematic, not geographic. All demo rows are labelled `synthetic_demo`.

## Imported data

- District aggregate CSV records are labelled `public_aggregate` and retain a source name and source URL.
- Child-level measurements must use pseudonymous IDs and an approved data source. The import rejects headers containing obvious direct identifiers such as names, phone numbers, addresses, emails and Aadhaar identifiers.
- The application does not scrape restricted portals and does not claim imported data is authentic without the source fields supplied by the uploader.

## Data Trust Score

Current score components are provisional. Benchmark-fit and device-aware digit-heaping references are explicitly marked unavailable when no defensible reference exists. The score redistributes weights across available components and displays component coverage. It is not a probability that records are correct and must not be used to penalise staff.

## Growth model

The prediction interface remains unavailable until the teammate's model and metadata are added. The current integration contract returns a 30-day estimate only, with no automatic malnutrition diagnosis or alert. The available non-Indian development cohorts do not establish performance for Indian children.

## Operations scenarios

The included what-if simulation uses configurable assumed operating inputs until district-level operational observations are supplied. Its outputs are scenario examples based on assumptions and are not staffing recommendations.

## Production readiness boundary

This is a deployment-oriented competition prototype, not a certified clinical system. Before live child-level use, the responsible authorities and public-health experts must approve the data flows, access policy, retention schedule, alert thresholds and intended use. Production authentication, backups, monitoring and incident procedures must be configured for the specific deployment.


## Escalation schedule

The Render scheduled job checks open actions every 15 minutes and applies the configured role escalation stages. The workspace also checks overdue items when users review the relevant dashboards. Escalation assigns the next responsible role; it does not send SMS/WhatsApp or contact a health facility. Those channels require separate approved integration.
