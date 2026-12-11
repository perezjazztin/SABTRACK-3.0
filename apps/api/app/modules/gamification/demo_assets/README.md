# Participation demo evidence

These six JPEGs illustrate the synthetic participation fixtures. The application registers each image once in the existing private upload store and labels it **Demo Evidence** in the claim viewer.

| Asset | Seeded claim categories | Source |
| --- | --- | --- |
| `demo_segregation_proof.jpg` | Segregation | Existing project image `apps/web/public/images/tasks/proper_segregation.jpg` |
| `demo_cleanup_proof.jpg` | Community clean-up and cleanliness patrols (Other) | Existing project image `apps/web/public/images/tasks/waste_warrior.jpg` |
| `demo_recycling_proof.jpg` | Recycling drive and eco-brick drop-off | Built-in ImageGen, sorted PET bottles, tied cardboard, and completed eco-bricks at a community drop-off |
| `demo_compost_proof.jpg` | Composting workshop | Built-in ImageGen, ventilated compost bin with vegetable scraps and dry leaves |
| `demo_planting_proof.jpg` | Tree planting | Built-in ImageGen, freshly planted sapling and a watering can in a tropical park |
| `demo_ewaste_proof.jpg` | E-waste collection | Built-in ImageGen, organized electronics, batteries, and a bulb at a community drop-off |

The generated scenes use natural daylight and documentary framing with fictional settings. The JPEGs have a maximum edge of 1024 pixels and stripped metadata.

For an existing local development seed, `scripts/seed-demo.py --backfill-participation-evidence --dry-run` lists the claims eligible for repair. The repair matches the legacy reference, both claim and initiative demo flags, and the exact description written by the synthetic seeder.
