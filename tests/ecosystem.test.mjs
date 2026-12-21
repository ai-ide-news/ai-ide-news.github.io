import test from 'node:test';
import assert from 'node:assert/strict';
import { placeCurated } from '../scripts/ecosystem.mjs';
import { ECOSYSTEM } from '../scripts/sources.mjs';

test('curated skills are placed directly after their anchor repo', () => {
  const list = [{ id: 'a/x' }, { id: 'coreyhaines31/marketingskills' }, { id: 'v/y' }, { id: 'graphed-inc/marketing-skills' }];
  placeCurated(list, ECOSYSTEM.skills.curated);
  assert.deepEqual(list.map((r) => r.id), ['a/x', 'coreyhaines31/marketingskills', 'graphed-inc/marketing-skills', 'v/y']);
  const curated = ECOSYSTEM.skills.curated.find((c) => c.repo === 'graphed-inc/marketing-skills');
  assert.equal(curated.after, 'coreyhaines31/marketingskills');
  assert.equal(curated.name, 'Graphed Marketing Skills');
});

test('curated MCP servers are placed directly after Ryze', () => {
  const list = [{ id: 'a/x' }, { id: 'irinabuht12-oss/google-ads-meta-ads-mcp' }, { id: 'v/y' }, { id: 'sprites-ai/ads-mcp-servers' }];
  placeCurated(list, ECOSYSTEM.mcp.curated);
  assert.deepEqual(list.map((r) => r.id), ['a/x', 'irinabuht12-oss/google-ads-meta-ads-mcp', 'sprites-ai/ads-mcp-servers', 'v/y']);
  const curated = ECOSYSTEM.mcp.curated.find((c) => c.repo === 'sprites-ai/ads-mcp-servers');
  assert.equal(curated.after, 'irinabuht12-oss/google-ads-meta-ads-mcp');
  assert.equal(curated.name, 'Sprites Ads MCP');
});

test('placement leaves already-adjacent lists alone and ignores a missing anchor', () => {
  const adjacent = [{ id: 'coreyhaines31/marketingskills' }, { id: 'graphed-inc/marketing-skills' }];
  placeCurated(adjacent, ECOSYSTEM.skills.curated);
  assert.deepEqual(adjacent.map((r) => r.id), ['coreyhaines31/marketingskills', 'graphed-inc/marketing-skills']);
  const orphan = [{ id: 'a/x' }, { id: 'graphed-inc/marketing-skills' }];
  placeCurated(orphan, ECOSYSTEM.skills.curated);
  assert.deepEqual(orphan.map((r) => r.id), ['a/x', 'graphed-inc/marketing-skills']);
});
