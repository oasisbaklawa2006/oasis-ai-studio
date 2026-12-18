# Product Builder acceptance checklist

Proposed QA-01–QA-14 evidence matrix. Execute only against the verified isolated Core staging ref `uetglyqkgwuotonemdgc` after Core confirms migration and security checks. Never run write tests against Production or Genie QA.

| ID | Scenario | Expected evidence |
| --- | --- | --- |
| QA-01 | Fast Create loose/countable | 111/666/888 mapping 4/6/10 and reload |
| QA-02 | Full Editor loose/countable | Same mapping and persisted values |
| QA-03 | Nuts and mixes | Non-countable fields omitted |
| QA-04 | Packaging | Internal scope and no food-only fields |
| QA-05 | Storage modes | Ambient/chilled/frozen round-trip |
| QA-06 | Order and dispatch minimum | Separate quantity/UOM persistence |
| QA-07 | Carton fitment | Active version inherited, pending excluded |
| QA-08 | Taxonomy addition | Contributor pending approval; active dropdown excludes pending |
| QA-09 | Product draft | Contributor submission and reviewer approval preserve builder fields |
| QA-10 | Media draft | Audience and slot persist through approval |
| QA-11 | Media isolation | Anonymous cannot read internal media |
| QA-12 | BOM | Staff writes flags; contributor draft flags remain gated |
| QA-13 | Hamper billing | Itemized buckets, single-line warning and missing-rate guard |
| QA-14 | Negative permissions | Unauthorized writes denied and no internal SKU storefront visibility |

For each row record build SHA, verified backend ref, test identity role, timestamp, expected and actual outcome, and redacted screenshot or test output. Mark blocked if the backend or identity is unavailable. Do not record secrets.
