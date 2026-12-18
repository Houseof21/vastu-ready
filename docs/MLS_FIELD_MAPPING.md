# MLS field mapping (RESO Data Dictionary → Vastu Ready)

Adapter: `src/providers/mls/reso.ts` (server-only). Standard names below were checked
against the RESO Data Dictionary wiki (2026-12-18). **Whether Doorify MLS populates each
field, and what our license permits us to display/store, is UNVERIFIED until approved
Trestle access** — pull `$metadata` and a sample after approval and update this table.
Absent fields are treated as UNKNOWN, never defaulted.

| Our attribute | RESO field(s) | Notes |
|---|---|---|
| Listed-at (datetime) | `OnMarketTimestamp` | Low adoption nationally; preferred when present |
| Listed-at (date only) | `OnMarketDate` → `ListingContractDate` | Stored as ET midnight, precision `date` |
| Never used as listed-at | `ModificationTimestamp` | Drives incremental sync only |
| Price change time | `PriceChangeTimestamp` | Else event labeled "observed" |
| Status change time | `StatusChangeTimestamp` | Else "observed" |
| Bedrooms on main level | `MainLevelBedrooms` | "main or entry level" per RESO |
| Stories | `StoriesTotal` | |
| Private / community pool | `PoolPrivateYN` / `PoolCommunityYN` | Community field is newer (DD 2.2) |
| HOA monthly | `AssociationFee` + `AssociationFeeFrequency` | Monthly/Quarterly/Annually normalized; other → unknown |
| Facing (listing-reported) | `DirectionFaces` | Reported evidence; GIS estimate kept separately; disagreement → conflict |
| Garage spaces | `GarageSpaces` | |
| Photos / floor plan | `Media` (`MediaCategory`) | Display only where license permits |
| Agent-only | `PrivateRemarks`, `ShowingInstructions` | Never sent to client views |

Not yet mapped (planned once availability is confirmed): primary-bedroom level,
upper/lower bedroom counts, main-level full bath, step-free entry, office/study.
