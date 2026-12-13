import test from 'node:test';
import assert from 'node:assert/strict';
import {markProjectRendering, MissingRenderClaim} from '../app/atlas-render-claim.mjs';

function project(activeRenderId, displayStage) {
  const session = {};
  const projects = {
    async updateOne(filter, update, options) {
      assert.equal(options.session, session);
      assert.deepEqual(filter, {_id: 'project', activeRenderId: 'job'});
      assert.equal(update.$set.displayStage, 'rendering');
      const matched = filter.activeRenderId === activeRenderId;
      return {matchedCount: Number(matched), modifiedCount: Number(matched && displayStage !== 'rendering')};
    },
  };
  return markProjectRendering(projects, 'project', 'job', session);
}

test('an active job can start after browser narration already set rendering', async () => {
  await project('job', 'rendering');
  await project('job', 'queued');
});

test('a missing or superseded render claim aborts the transaction', async () => {
  await assert.rejects(project(undefined, 'rendering'), MissingRenderClaim);
  await assert.rejects(project('newer-job', 'rendering'), MissingRenderClaim);
});
