This repo contains the code used to import Protected Areas (Public Conservation Land) from DOC/LINZ into OpenStreetMap.

It uses the [osm-conflation-engine](https://github.com/osm-nz/osm-conflation-engine), which means that the conflation process runs automatically each month.
You can see the results [👉on the website👈](https://osm-nz.github.io/osm-conflation-engine/#/project/ref:linz:napalis_id)

To run this script:

1. Create a file called `.env` which should contain `LINZ_API_KEY=XXXXXX`, where `XXXXXX` is the token from koordinates.
2. Run `npm start`.
