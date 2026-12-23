'use strict';
// Register the same deterministic synthetic controls used by the research
// reports, using the existing npm run test:bridge discovery pattern.
// CI installs the pinned M-D native simulator. No campaigns, stored human
// logs, optional private actor weights, GPU, phone or network required.
require('../../research/value_v2/test.cjs');
require('../../research/value_v2/expansion/test.cjs');
require('../../research/value_v2/qstudy/test.cjs');
