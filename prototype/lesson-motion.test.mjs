import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {illustrationPreviewFrames, isIllustration, illustrationShapes, illustrationPose, fitGeneratedIllustration} from './illustrated-motion.mjs';
import {lessons, lessonFor, lessonPrompt, selectedShot, liftPose, inputCylinder, needsCustomAmounts} from './lesson-motion.mjs';

const titles = ['How a hydraulic lift works', 'The water cycle', 'DNS basics', 'Compound interest', 'How a refrigerator works', 'How the heart pumps blood', 'How a zipper joins two rows of teeth', 'Why a pinhole camera flips the image', 'How a pendulum transfers energy', 'How a fixed pulley changes the direction of force'];
const bundle = await build({
  entryPoints: ['prototype/illustrated-video.jsx'], format: 'cjs', platform: 'node',
  external: ['react'], bundle: true, write: false,
});
const mod = {exports:{}};
// Load the local component with the test runner's React instance.
const component = new Function('module', 'require', bundle.outputFiles[0].text);
component(mod, createRequire(import.meta.url));
function draw(illustration, elapsedFrames) {
  return renderToStaticMarkup(React.createElement(mod.exports.IllustratedGraphic, {illustration, elapsedFrames, availableFrames: 450}));
}

test('lift maintains swept volume and platform continuity across each stroke', () => {
  const pose = liftPose;
  for (const step of ['setup','press','rise','lower']) {
    for (let i=0;i<=100;i++) {
      const {small, large, handle} = pose(step, i/100);
      assert.ok(handle + inputCylinder.handleHeight < inputCylinder.opening);
      assert.ok(Math.abs(small-390-3*(390-large))<1e-8);
      assert.ok(large>=340 && large<=390 && small>=390 && small<=540);
    }
  }
  for (const [a,b] of [['setup','press'],['press','rise'],['rise','lower'],['lower','setup']]) {
    assert.deepEqual(pose(a,1),pose(b,0));
  }
});

test('circuit lessons require a complete subject in prompts, shot choices and validation', () => {
  for (const title of ['How does a refrigerator magnet work?', 'Fridge magnets',
    'How do artificial heart pumps work?', 'How does a mechanical heart pump work?',
    'Heart pumps explained', 'A heart pump', 'Heart pump basics', 'The heart pumps for beginners',
    'How do heart pumps work?', 'A refrigerator door seal', 'A model of the human heart muscle']) {
    assert.equal(lessonFor(title), undefined, title);
    assert.equal(lessonPrompt(title), '', title);
    for (const step of ['pump', 'compress']) assert.equal(selectedShot(title, step), undefined, title);
  }
  for (const [title, key] of [
    ['How does a refrigerator work?', 'fridge'], ['How do fridges keep food cold?', 'fridge'],
    ['The refrigeration cycle explained', 'fridge'], ['Vapor-compression refrigeration', 'fridge'],
    ['How does the heart pump?', 'heart'], ['How the human heart pumps', 'heart'],
    ['How does the human heart pump blood?', 'heart'], ['How blood flows through the heart', 'heart'],
    ['  THE   CARDIAC CYCLE! ', 'heart'], ['How the heart beats', 'heart'],
  ]) {
    assert.equal(lessonFor(title), lessons[key], title);
    assert.ok(lessonPrompt(title).includes(JSON.stringify(lessons[key].actions)), title);
    for (const step of Object.keys(lessons[key].actions)) {
      assert.deepEqual(selectedShot(title, step).illustration, {lesson:key, step}, title);
    }
  }
});

test('all approved shots animate after their cue and render without invalid coordinates', () => {
  Object.values(lessons).forEach(({actions},index)=>{
    for (const step of Object.keys(actions)) {
      const {illustration,motion} = selectedShot(titles[index],step);
      assert.ok(isIllustration(illustration));
      assert.equal(motion,actions[step]);
      const start=draw(illustration,0);
      assert.equal(start,draw(illustration,-12));
      const mid=draw(illustration,223);
      assert.notEqual(start,mid);
      assert.doesNotMatch(mid,/NaN|undefined|Infinity/);
    }
  });
  for (const title of ['How does the heart work?', 'How does the human heart pump blood?', 'The human heart.']) {
    assert.equal(selectedShot(title, 'pump')?.illustration.lesson, 'heart');
  }
  assert.equal(selectedShot('Heart-shaped leaves', 'pump'), undefined);
  assert.equal(selectedShot('A bicycle', 'rise'),undefined);
  assert.equal(selectedShot('DNS','rise'),undefined);
  assert.equal(isIllustration({lesson:'lift',step:'constructor'}),false);
  assert.equal(isIllustration({lesson:'__proto__',step:'rise'}),false);
});

test('general drawings support each reusable symbol with the standard animation clock', () => {
  for (const shape of illustrationShapes.slice(4)) {
    const subject={shape,color:'blue',width:28,height:36,x:25,y:50,action:'move',dx:40};
    const illustration={style:'studio',objects:[subject,{...subject,shape:'rectangle',y:80,action:'still'}]};
    assert.ok(isIllustration(illustration));
    assert.match(draw(illustration,50),/0 0 100 100/);
    assert.notEqual(draw(illustration,0),draw(illustration,180));
  }
});

test('generated lesson shots survive approval, scoped revision and custom replacement', async t => {
  const {outputFiles} = await build({
    stdin: {contents: "export * from './app/storyboard-generator.ts'; export * from './app/storyboard-render.ts';", resolveDir:process.cwd()},
    format:'esm',platform:'node',bundle:true,write:false,
  });
  const {generateStoryboard,reviseStoryboard,checkStoryboardRender} = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY='test-only';
  t.after(() => {
    if(originalKey===undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY=originalKey;
  });
  const scenes = Object.keys(lessons.lift.actions).map(shot=>({
    title:shot,visualType:'illustrated',motion:'Lift',shot,cue:'Watch',reviewNote:'',
    narration:'Watch the piston ' + 'as the liquid moves through the connected cylinders. '.repeat(5),
  }));
  const replies = [scenes,[{...scenes[1],narration:scenes[1].narration+' Look closely.'}],
    [{...scenes[1],shot:'custom'}],
    [{motion:'Move the gear.',illustration:{style:'studio',objects:[
      {shape:'rectangle',color:'gray',x:50,y:80,width:60,height:6,action:'still'},
      {shape:'gear',color:'amber',x:40,y:40,width:30,height:35,action:'turn'},
    ]}}],
  ];
  let lastPrompt;
  const auditReplies=[];
  const storyboardSchemas=[];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    const request=JSON.parse(options.body);
    const prompt=request.contents[0].parts[0].text;
    if (prompt.startsWith('Audit these vector')) {
      const {scenes}=JSON.parse(prompt.split('\n').at(-1));
      const issues=auditReplies.shift() ?? {};
      const text=JSON.stringify({scenes:scenes.map(({scene})=>({scene,issue:issues[scene] ?? ''}))});
      return Response.json({candidates:[{content:{parts:[{text}]}}]});
    }
    lastPrompt=prompt;
    const schema=request.generationConfig.responseJsonSchema.properties.scenes;
    if (schema.items.properties.coinSteps) storyboardSchemas.push(schema);
    const text=JSON.stringify({scenes:replies.shift()});
    return Response.json({candidates:[{content:{parts:[{text}]}}]});
  });
  const draft={title:titles[0],explanation:''};
  const signal=new AbortController().signal;
  const board=await generateStoryboard(draft,'mock',signal);
  const approval=checkStoryboardRender(board);
  assert.deepEqual(approval.input.scenes.map(s=>s.illustration.step),scenes.map(s=>s.shot));
  for (const index of [4,5]) {
    const lesson = Object.values(lessons)[index];
    const steps = Object.keys(lesson.actions);
    replies.unshift(scenes.map((scene,i)=>({...scene,shot:steps[i],motion:lesson.actions[steps[i]]})));
    const generated = await generateStoryboard({...draft,title:titles[index]},'mock',signal);
    assert.deepEqual(checkStoryboardRender(generated).input.scenes.map(s=>s.illustration.step),steps);
  }
  const revision=await reviseStoryboard(board,draft,'Simplify',board.scenes[1].id,'mock',signal);
  assert.equal(storyboardSchemas.length,4);
  assert.deepEqual(storyboardSchemas.map(schema=>schema.maxItems),[undefined,undefined,undefined,1]);
  for (const schema of storyboardSchemas) {
    assert.equal(schema.items.properties.coinSteps.maxItems,undefined);
  }
  replies.unshift(scenes.slice(0,2));
  await assert.rejects(generateStoryboard(draft,'mock',signal),/three to eight scenes/);
  replies.unshift(scenes);
  await assert.rejects(reviseStoryboard(board,draft,'Simplify',board.scenes[1].id,'mock',signal),/scene scope/);
  assert.equal(revision.scenes[0],board.scenes[0]);
  assert.equal(revision.scenes[1].visual.parameters.illustration.step,'press');
  const custom=await reviseStoryboard(revision,draft,'Replace with a gear',board.scenes[1].id,'mock',signal);
  assert.equal(checkStoryboardRender(custom).input.scenes[1].illustration.objects[1].shape,'gear');
  for (const shot of ['release', 'rain', undefined]) {
    replies.push([{...scenes[1],shot,motion:'Lower the car'}]);
    await assert.rejects(reviseStoryboard(board,draft,'Lower the car',board.scenes[1].id,'mock',signal),
      /unsupported animation|without choosing an animation/);
  }
  replies.push([{...scenes[1],shot:'lower',motion:'Lower the car'}]);
  const lowered=await reviseStoryboard(board,draft,'Lower the car',board.scenes[1].id,'mock',signal);
  const input=checkStoryboardRender(lowered).input.scenes[1];
  assert.equal(input.illustration.step,'lower');
  assert.equal(input.motion,lessons.lift.actions.lower);

  const bridge={...scenes[1],shot:'lower',motion:'Lower the car onto the bridge.',
    narration:'Lower the car onto the bridge. '+scenes[1].narration};
  replies.push([bridge]);
  const overBridge=await reviseStoryboard(board,draft,bridge.motion,board.scenes[1].id,'mock',signal);
  const bridgeInput=checkStoryboardRender(overBridge).input.scenes[1];
  assert.equal(bridgeInput.illustration.step,'lower');
  assert.equal(bridgeInput.motion,lessons.lift.actions.lower);

  const wind=scenes.map(({shot,...scene})=>({...scene,title:shot,motion:'Spin the rotor',
    narration:'Watch the turbine turn. '+'Wind turns the rotor and the generator supplies electricity to the lamp. '.repeat(3)}));
  const rotor=action=>({motion:'Spin the blades.',illustration:{style:'studio',objects:[
    {shape:'rectangle',color:'white',x:40,y:65,width:4,height:52,action:'still'},
    {shape:'fan',color:'blue',x:40,y:40,width:30,height:35,action},
  ]}});
  const windDraft={title:'Energy from wind',explanation:''};
  for (const [title,shot] of [['How does a refrigerator magnet work?', 'compress'], ['How do artificial heart pumps work?', 'pump'],
    ['Heart pumps explained', 'pump'], ['A heart pump', 'pump']]) {
    replies.push(wind.map(scene=>({...scene,shot})),wind.map(()=>rotor('spin')));
    const customBoard=await generateStoryboard({title,explanation:''},'mock',signal);
    assert.equal(storyboardSchemas.at(-1).items.properties.shot,undefined);
    assert.ok(checkStoryboardRender(customBoard).input.scenes.every(s=>s.illustration.objects?.length));
  }
  replies.push(wind,[rotor('spin'),rotor('reveal'),rotor('spin'),rotor('spin')],[rotor('spin')]);
  const turbine=await generateStoryboard(windDraft,'mock',signal);
  assert.deepEqual(checkStoryboardRender(turbine).input.scenes.map(s=>s.illustration.objects[1].action),Array(4).fill('spin'));
  assert.equal(JSON.parse(lastPrompt.split('\n').at(-1)).scenes.length,1);
  assert.deepEqual(JSON.parse(lastPrompt.split('\n').at(-1)).scenes[0].existingIllustration,rotor('reveal').illustration);
  for (const change of [{shape:'phone'}, {x:55}, {color:'red'}]) {
    const unrelated=rotor('spin');
    Object.assign(unrelated.illustration.objects[1],change);
    replies.push(wind,[rotor('reveal'),rotor('spin'),rotor('spin'),rotor('spin')],[unrelated]);
    const guarded=await generateStoryboard(windDraft,'mock',signal);
    assert.deepEqual(checkStoryboardRender(guarded).input.scenes[0].illustration,rotor('reveal').illustration);
  }
  for (const action of ['spin','shuttle','beat','flow']) {
    assert.equal(illustrationPreviewFrames(rotor(action).illustration,450),450);
    assert.equal(illustrationPreviewFrames(rotor(action).illustration,50),50);
  }
  assert.equal(illustrationPreviewFrames(rotor('turn').illustration,450),180);
  replies.push(wind,wind.map(()=>rotor('reveal')),[]);
  const fallback=await generateStoryboard(windDraft,'mock',signal);
  assert.equal(checkStoryboardRender(fallback).input.scenes[0].illustration.objects[1].action,'reveal');

  const misplaced=rotor('spin');
  misplaced.illustration.objects[1].shape='phone';
  replies.push(wind,[rotor('spin'),misplaced,rotor('spin'),rotor('spin')],[rotor('spin')]);
  const fixed=await generateStoryboard(windDraft,'mock',signal);
  assert.equal(checkStoryboardRender(fixed).input.scenes[1].illustration.objects[1].shape,'fan');
  const redraw=JSON.parse(lastPrompt.split('\n').at(-1)).scenes;
  assert.equal(redraw.length,1);
  assert.match(redraw[0].correction,/unrelated phone/);
  replies.push(wind,[rotor('spin'),misplaced,rotor('spin'),rotor('spin')],[misplaced]);
  await assert.rejects(generateStoryboard(windDraft,'mock',signal),/Scene 2 could not be matched/);

  auditReplies.push({3:'The blade is disconnected from the axle.'},{});
  replies.push(wind,wind.map(()=>rotor('spin')),[rotor('turn')]);
  const rechecked=await generateStoryboard(windDraft,'mock',signal);
  assert.deepEqual(checkStoryboardRender(rechecked).input.scenes.map(s=>s.illustration.objects[1].action),
    ['spin','spin','turn','spin']);
  auditReplies.push({3:'Wrong direction'},{3:'Still wrong'});
  replies.push(wind,wind.map(()=>rotor('spin')),[rotor('turn')]);
  await assert.rejects(generateStoryboard(windDraft,'mock',signal),/Scene 3 could not be matched/);

  const finance={title:'Compound interest',explanation:''};
  const qualitative=Object.keys(lessons.compound.actions).map(shot=>({
    title:shot,visualType:'illustrated',shot,motion:'Show the deposit',cue:'Watch',reviewNote:'',
    narration:'Watch the balance grow. '+'Keeping interest invested increases the balance that earns future interest. '.repeat(4),
  }));
  const exact={...qualitative[1],narration:'Ten original coins earn one additional coin. '+qualitative[1].narration};
  const drawing={motion:'Highlight the account.',illustration:{style:'studio',objects:[
    {shape:'rectangle',color:'gray',x:50,y:80,width:60,height:6,action:'still'},
    {shape:'laptop',color:'blue',x:40,y:40,width:30,height:35,action:'pulse'},
  ]}};
  replies.push(qualitative);
  const balance=await generateStoryboard(finance,'mock',signal);
  assert.equal(checkStoryboardRender(balance).input.scenes[1].illustration.step,'earn');
  const stale=structuredClone(balance);
  stale.scenes[1].narration=exact.narration;
  assert.match(checkStoryboardRender(stale).failure.message,/custom drawing/);
  replies.push(qualitative.with(1,exact),qualitative.map(()=>drawing));
  const numeric=await generateStoryboard(finance,'mock',signal);
  assert.deepEqual(checkStoryboardRender(numeric).input.scenes.map(s=>s.illustration),qualitative.map(()=>drawing.illustration));
  replies.push([{...exact,narration:'10 coins earn 1 coin. '+qualitative[1].narration}],qualitative.map(()=>drawing));
  const changed=await reviseStoryboard(balance,finance,'Use exact numbers',balance.scenes[1].id,'mock',signal);
  assert.deepEqual(checkStoryboardRender(changed).input.scenes[1].illustration,drawing.illustration);
  // An amount in the opening custom drawing rules out fixed stacks later on.
  const deposit={...qualitative[0],narration:'Start with three coins. '+qualitative[0].narration};
  const coins={...drawing,illustration:{style:'studio',objects:[25,50,75].map(x=>({
    shape:'coin',color:'amber',x,y:40,width:16,height:20,action:'reveal',
  }))}};
  const mixed=structuredClone(balance);
  mixed.scenes[0].narration=deposit.narration;
  mixed.scenes[0].visual.parameters.illustration=coins.illustration;
  assert.match(checkStoryboardRender(mixed).failure?.message ?? '',/custom drawing/);
  replies.push([{...deposit,shot:'custom',illustration:coins.illustration}], [drawing,drawing,drawing]);
  const revisedDeposit=await reviseStoryboard(balance,finance,'Start with three coins',balance.scenes[0].id,'mock',signal);
  const request=JSON.parse(lastPrompt.split('\n').at(-1));
  assert.equal(request.balanceContext[0].narration,deposit.narration);
  assert.deepEqual(request.scenes.map(part=>part.title),['earn','reinvest','grow']);
  const exported=checkStoryboardRender(revisedDeposit).input.scenes;
  assert.deepEqual(exported[0].illustration,coins.illustration);
  for (const [i,part] of exported.entries()) {
    assert.equal(part.illustration.lesson,undefined);
    if (i) assert.equal(part.narration,balance.scenes[i].narration);
  }
  const stack=count=>({...drawing,illustration:{style:'studio',objects:Array.from({length:count},(_,i)=>({
    ...coins.illustration.objects[0],x:10+i*10,width:8,
  }))}});
  const depositPatch=count=>({...deposit,shot:'custom',illustration:stack(count).illustration,
    narration:'Start with '+count+' coins. '+qualitative[0].narration});
  const counts=board=>checkStoryboardRender(board).input.scenes.map(part=>part.illustration.objects.length);
  async function example(lines, drawings) {
    replies.push(qualitative.map((scene,i)=>({...scene,narration:lines[i]+' '+scene.narration})));
    if (drawings) replies.push(drawings);
    return generateStoryboard(finance,'mock',signal);
  }
  for (const [verb,n] of [['doubles',6],['triples',9]]) {
    const multiplied=await example(['Start with three coins.','The balance '+verb+'.','Keep this balance.','Watch the account.'],
      [stack(3),stack(3),stack(3),stack(3)]);
    assert.deepEqual(counts(multiplied),[3,n,n,n]);
    assert.equal(multiplied.scenes[1].visual.parameters.transactions[0].operation,'multiply');
  }
  await assert.rejects(example(['Start with three coins.','Earn two coins. The balance is now seven coins.',
    'Keep this balance.','Watch the account.']),/coin calculation in scene 2/);
  for (const [words,n] of [['The balance now doubles.',6],['Do not double the balance.',3]]) {
    const board=await example(['Start with three coins.',words,'Keep this balance.','Watch the account.'],
      [stack(3),stack(6),stack(6),stack(6)]);
    assert.deepEqual(counts(board),[3,n,n,n]);
  }
  await assert.rejects(example(['Start with three coins.','The balance doubles to seven coins.',
    'Keep this balance.','Watch the account.']),/coin calculation in scene 2/);
  await assert.rejects(example(['Start with three coins.','Earn two coins.',
    'Your balance is now seven coins.','Watch the account.']),/coin calculation in scene 3/);
  const plan=qualitative.map((scene,i)=>({...scene,narration:'{{coins}} '+scene.narration.replace('Watch the balance grow.', 'Watch the account closely.'),
    coinSteps:[{operation:['set','multiply','add','hold'][i],amount:[3,2,20,0][i]}]}));
  replies.push(plan.with(1,{...plan[1],coinSteps:[],narration:'Earn two coins. '+qualitative[1].narration}));
  await assert.rejects(generateStoryboard(finance,'mock',signal),/coin calculation in scene 2/);
  replies.push(plan);
  const planned=await generateStoryboard(finance,'mock',signal);
  const goal='Long term goals help you decide when to save for a trip.';
  const withGoal=structuredClone(balance);
  withGoal.scenes[2].narration+=' '+goal;
  const before=structuredClone(withGoal);
  replies.push([{...plan[0],shot:'custom',narration:'{{coins}}',cue:'',coinSteps:[{operation:'set',amount:4}]}]);
  const introduced=await reviseStoryboard(withGoal,finance,'Start with four coins',withGoal.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(introduced),[4,4,4,4]);
  assert.deepEqual(introduced.scenes.map(s=>s.visual.parameters.transactions[0].operation),['set','hold','hold','hold']);
  assert.deepEqual(withGoal,before);
  assert.ok(checkStoryboardRender(introduced).input.scenes[2].narration.endsWith(goal));
  const tip='Saving more money helps you reach your goal.';
  const opening={...plan[0],shot:'custom',narration:'{{coins}}',cue:'',coinSteps:[{operation:'set',amount:4}]};
  async function reviseWithComment(line) {
    replies.push(qualitative.with(2,{...qualitative[2],narration:qualitative[2].narration+' '+line}));
    const base=await generateStoryboard(finance,'mock',signal);
    assert.ok(checkStoryboardRender(base).input);
    replies.push([opening]);
    return reviseStoryboard(base,finance,'Start with four coins',base.scenes[0].id,'mock',signal);
  }
  const advised=await reviseWithComment(tip);
  assert.deepEqual(counts(advised),[4,4,4,4]);
  assert.ok(checkStoryboardRender(advised).input.scenes[2].narration.endsWith(tip));
  for (const line of ['Your savings can help you reach your goals.', 'Add a note to your journal.',
    'A balance is a snapshot of what is available at a particular moment.']) {
    assert.ok(checkStoryboardRender(await reviseWithComment(line)).input.scenes[2].narration.endsWith(line));
  }
  const advice='Saving more money can help with a future trip. Check your balance regularly.';
  assert.ok(checkStoryboardRender(await reviseWithComment(advice)).input.scenes[2].narration.endsWith(advice));
  for(const claim of ['All your funds vanished.', 'You have run out of coins.', 'You have used up every coin.',
    'The jar is bare.', 'An unfamiliar teaching sentence.', 'You now have twice as many.', 'Your funds have vanished.',
    'You have no savings left.', 'The account has been wiped out.', 'Now your funds have disappeared.', tip+' Your funds have vanished.']){
    const pending=await reviseWithComment(claim);
    assert.ok(pending.scenes[2].narration.endsWith(claim));
    assert.ok(pending.scenes[2].reviewFlags.some(f=>f.blocking && f.code==='COIN_NARRATION_REVIEW'));
    assert.equal(checkStoryboardRender(pending).failure.code,'UNRESOLVED_REVIEW_FLAGS');
    pending.scenes[2].reviewFlags=[];
    assert.ok(checkStoryboardRender(pending).failure);
    // Previously migrated boards can have matching source, template and speech.
    const stale=structuredClone(advised);
    const scene=stale.scenes[2], params=scene.visual.parameters;
    params.coinSource.narration=params.coinSource.narration.replace(tip,claim);
    params.coinTemplate=params.coinTemplate.replace(tip,claim);
    scene.narration=scene.narration.replace(tip,claim);
    assert.ok(checkStoryboardRender(stale).failure);
  }
  const flagged=await reviseWithComment('You have used up every coin.');
  replies.push([{...opening,coinSteps:[{operation:'set',amount:5}]}]);
  const stillPending=await reviseStoryboard(flagged,finance,'Start with five',flagged.scenes[0].id,'mock',signal);
  assert.equal(checkStoryboardRender(stillPending).failure.code,'UNRESOLVED_REVIEW_FLAGS');
  assert.ok(stillPending.scenes[2].narration.includes('You have used up every coin.'));
  replies.push([{...opening,title:'Record the balance',coinPrompt:'Add a note to your journal.',
    coinSteps:[{operation:'hold',amount:0}]}]);
  const resolved=await reviseStoryboard(stillPending,finance,'Keep this balance and suggest journaling',
    stillPending.scenes[2].id,'mock',signal);
  assert.deepEqual(counts(resolved),[5,5,5,5]);
  assert.ok(resolved.scenes[2].narration.includes('Add a note to your journal.'));
  assert.ok(!resolved.scenes[2].visual.parameters.coinSource);
  assert.ok(!resolved.scenes[2].reviewFlags.some(f=>f.blocking));
  assert.ok(flagged.scenes[2].reviewFlags.some(f=>f.blocking));
  const savings={title:'Saving coins',explanation:''};
  const savingPlan=plan.map(scene=>({...scene,shot:'custom'}));
  replies.push(savingPlan);
  const other=await generateStoryboard(savings,'mock',signal);
  assert.equal(checkStoryboardRender(other).input.scenes[1].illustration.objects.length,6);
  for (let count=3;count<=8;count++){
    const guided=Array.from({length:count},(_,i)=>({...savingPlan[i%4],narration:'{{coins}}',cue:'',
      coinSteps:[i===0?{operation:'set',amount:4}:{operation:'hold',amount:0}],
      ...(i===0 ? {coinPrompt:'Learn how to save more money.'}:i===1?{coinPrompt:'Find out how to save more coins.'}:{})}));
    replies.push(guided);
    const draft=await generateStoryboard(savings,'mock',signal);
    assert.deepEqual(counts(draft),Array(count).fill(4));
    assert.ok(draft.scenes[0].narration.includes(guided[0].coinPrompt));
    assert.ok(draft.scenes[1].narration.includes(guided[1].coinPrompt));
    assert.ok(draft.estimatedDurationMs>=60000 && draft.estimatedDurationMs<=120000);
  }
  replies.push(savingPlan.with(1,{...savingPlan[1],narration:'{{coins}}',coinPrompt:'Anything goes.'}));
  await assert.rejects(generateStoryboard(savings,'mock',signal),/coin calculation in scene 2/);
  const wrong=structuredClone(other);
  wrong.scenes[1].visual.parameters.illustration=stack(4).illustration;
  assert.ok(checkStoryboardRender(wrong).failure);
  replies.push([{...savingPlan[0],coinSteps:[{operation:'set',amount:4}]}]);
  const changedSavings=await reviseStoryboard(other,savings,'Start with four coins',other.scenes[0].id,'mock',signal);
  assert.equal(checkStoryboardRender(changedSavings).input.scenes[1].illustration.objects.length,8);
  for(const line of ['Now multiply the balance by two.','We double it now.','Multiply by three.']){
    replies.push(savingPlan.with(1,{...savingPlan[1],coinSteps:[],narration:line+' '+qualitative[1].narration}));
    await assert.rejects(generateStoryboard(savings,'mock',signal),/coin calculation in scene 2/);
  }
  for(const line of ['Three times two equals seven.','That leaves seven in the account.',
    'You have just as many coins as before.','You have run out of coins.','You have exactly what you started with.',
    'The balance did not change.',"The balance didn't change.",'You now have nothing.',
    'The balance has stayed the same.','The balance is the same as before.',
    'Learn more about why the balance fell.','The account is now empty.','You have fewer coins than before.','Your balance has fallen.',
    'Do not double the balance.','The balance will triple.','The balance should stay the same.']){
    replies.push(savingPlan.with(1,{...savingPlan[1],narration:savingPlan[1].narration+' '+line}));
    await assert.rejects(generateStoryboard(savings,'mock',signal),/coin calculation in scene 2/);
    const tampered=structuredClone(other);
    tampered.scenes[1].visual.parameters.coinTemplate+=' '+line;
    tampered.scenes[1].narration+=' '+line;
    assert.ok(checkStoryboardRender(tampered).failure);
  }
  replies.push(qualitative.map((scene,i)=>({...scene,shot:'custom',
    narration:['Start with three coins.','The balance doubles.','Keep this balance.','Watch the account.'][i]+' '+scene.narration})),
    [stack(3),stack(4),stack(4),stack(4)]);
  const imported=await generateStoryboard(savings,'mock',signal);
  assert.deepEqual(counts(imported),[3,6,6,6]);
  const original=structuredClone(imported);
  replies.push([{...savingPlan[0],coinSteps:[{operation:'set',amount:4}]}]);
  const upgraded=await reviseStoryboard(imported,savings,'Start with four coins',imported.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(upgraded),[4,8,8,8]);
  assert.deepEqual(imported,original);
  assert.ok(upgraded.scenes.every(s=>s.visual.parameters.coinTemplate));
  assert.match(upgraded.scenes[1].narration,/Multiply the balance by 2.*8 coins/);
  assert.match(upgraded.scenes[2].narration,/Keep this balance/);
  const explainedLegacy=structuredClone(original);
  explainedLegacy.scenes[1].narration=explainedLegacy.scenes[1].narration.replace(
    'The balance doubles.', 'The balance doubles because your employer matches your savings.');
  const snapshot=structuredClone(explainedLegacy);
  assert.ok(checkStoryboardRender(snapshot).input);
  replies.push([{...savingPlan[0],coinSteps:[{operation:'set',amount:4}]}]);
  const preserved=await reviseStoryboard(explainedLegacy,savings,'Start with four coins',explainedLegacy.scenes[0].id,'mock',signal);
  const spoken=checkStoryboardRender(preserved).input.scenes[1].narration;
  assert.match(spoken,/8 coins because your employer matches your savings\. Watch/);
  assert.deepEqual(explainedLegacy,snapshot);
  assert.deepEqual(counts(preserved),[4,8,8,8]);
  for (const explanation of [' because your parents match your savings.', '. Record the gift in your notebook.']) {
    const legacy=structuredClone(original);
    legacy.scenes[1].narration=legacy.scenes[1].narration.replace('doubles.', 'doubles'+explanation);
    assert.ok(checkStoryboardRender(legacy).input);
    let board=legacy;
    for (const amount of [4,5]) {
      replies.push([{...savingPlan[0],coinSteps:[{operation:'set',amount}]}]);
      board=await reviseStoryboard(board,savings,'Change the opening',board.scenes[0].id,'mock',signal);
      assert.ok(checkStoryboardRender(board).input.scenes[1].narration.includes((2*amount)+' coins'+explanation));
    }
    const changed=board.scenes[1];
    changed.visual.parameters.coinTemplate+=' The balance fell.';
    changed.narration+=' The balance fell.';
    assert.ok(!checkStoryboardRender(board).input);
    const forged={...savingPlan[1],coinSource:changed.visual.parameters.coinSource,
      narration:changed.visual.parameters.coinTemplate.replace(' The balance fell.','')};
    replies.push(savingPlan.with(1,forged));
    await assert.rejects(generateStoryboard(savings,'mock',signal),/coin calculation in scene 2/);
  }
  const oldCopy=structuredClone(original);
  for(const scene of oldCopy.scenes) delete scene.visual.parameters.transactions;
  replies.push([{...savingPlan[0],coinSteps:[{operation:'set',amount:5}]}]);
  const migrated=await reviseStoryboard(oldCopy,savings,'Start with five coins',oldCopy.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(migrated),[5,10,10,10]);
  assert.ok(oldCopy.scenes.every(scene=>!scene.visual.parameters.transactions));
  const shorter=savingPlan.map(s=>({...s,narration:'{{coins}} Watch the account closely. '+
    'Keeping interest invested increases the balance that earns future interest. '.repeat(3)}));
  replies.push(shorter,shorter);
  const generatedShort=await generateStoryboard(savings,'mock',signal);
  const revisedShort=await reviseStoryboard(other,savings,'Shorten',undefined,'mock',signal);
  assert.equal(generatedShort.estimatedDurationMs,66400);
  assert.equal(generatedShort.estimatedDurationMs,revisedShort.estimatedDurationMs);
  assert.deepEqual(checkStoryboardRender(generatedShort).input,checkStoryboardRender(revisedShort).input);
  const neutral='Learn more about saving money. One important idea is patience. Two friends save for 3 years. One useful step is to check your balance. ';
  replies.push(savingPlan.with(1,{...savingPlan[1],narration:neutral+savingPlan[1].narration}));
  const explained=await generateStoryboard(savings,'mock',signal);
  assert.ok(checkStoryboardRender(explained).input.scenes[1].narration.startsWith(neutral));
  const output=checkStoryboardRender(planned).input.scenes;
  assert.equal(output[1].illustration.objects.length,6);
  assert.match(output[1].narration,/Multiply the balance by 2. The balance is now 6 coins/);
  assert.deepEqual(output[2].labels,['Account balance','26 coins']);
  for(const change of [
    s=>s.visual.parameters.labels[1]='27 coins',
    s=>s.visual.parameters.transactions[0].resultingBalance=27,
    s=>s.narration=s.narration.replace('26 coins','27 coins'),
  ]){
    const copy=structuredClone(planned);
    change(copy.scenes[2]);
    assert.ok(checkStoryboardRender(copy).failure);
  }
  replies.push([{...plan[0],coinSteps:[{operation:'set',amount:4}]}]);
  const replanned=await reviseStoryboard(planned,finance,'Start with four coins',planned.scenes[0].id,'mock',signal);
  const revisedInput=checkStoryboardRender(replanned).input.scenes;
  assert.equal(revisedInput[1].illustration.objects.length,8);
  assert.deepEqual(revisedInput[3].labels,['Account balance','28 coins']);
  assert.match(revisedInput[3].narration,/28 coins/);
  const stated=await example(['Start with three coins.','Your balance is now six coins.',
    'Keep this balance.','Watch the account.'],[stack(3),stack(4),stack(4),stack(5)]);
  assert.deepEqual(counts(stated),[3,6,6,6]);
  const large=await example(['Start with twenty five coins.','Deposit twenty-five coins.',
    'Start with one hundred and twenty coins.','Deposit one thousand coins.']);
  const staleAccount=structuredClone(large);
  staleAccount.scenes[1].narration=staleAccount.scenes[1].narration.replace('Deposit twenty-five coins','The balance triples');
  assert.ok(checkStoryboardRender(staleAccount).failure);
  const balances=board=>checkStoryboardRender(board).input.scenes.map(s=>s.labels);
  assert.deepEqual(balances(large),[25,50,120,1120].map(n=>['Account balance',n+' coins']));
  assert.ok(large.scenes.every(scene=>scene.visual.type==='diagram' && !scene.visual.parameters.illustration));
  replies.push([{...qualitative[0],visualType:'diagram',shot:'custom',motion:'Fade in the diagram.',
    narration:'Start with thirty-five coins. '+qualitative[0].narration}]);
  const changedLarge=await reviseStoryboard(large,finance,'Start with 35 coins',large.scenes[0].id,'mock',signal);
  assert.deepEqual(balances(changedLarge).map(labels=>labels[1]),['35 coins','60 coins','120 coins','1120 coins']);
  assert.deepEqual(stated.scenes[1].visual.parameters.transactions,
    [{startingBalance:3,operation:'set',amount:6,resultingBalance:6}]);
  assert.deepEqual(stated.scenes.slice(2).map(s=>s.visual.parameters.transactions[0].operation),['hold','hold']);
  assert.equal(stated.scenes[1].cues[0].action,'Reveal 6 coins in sequence.');
  assert.equal(stated.scenes[1].visual.parameters.description,stated.scenes[1].cues[0].action);
  const outdated=structuredClone(stated);
  outdated.scenes[1].visual.parameters.illustration=stack(4).illustration;
  assert.match(checkStoryboardRender(outdated).failure.message,/scene 2.*4 coins.*6/);
  const reset={...qualitative[1],shot:'custom',illustration:stack(4).illustration,
    narration:'Your balance is now five coins. '+qualitative[1].narration};
  replies.push([reset],[stack(4),stack(5)]);
  const revised=await reviseStoryboard(stated,finance,'Change the balance to five coins',stated.scenes[1].id,'mock',signal);
  assert.deepEqual(counts(revised),[3,5,5,5]);
  assert.deepEqual(counts(stated),[3,6,6,6]);
  const later=await example(['What is saving?','Deposit three coins.','Deposit two coins.',
    'Start with 7 coins. Remove one coin.'],[drawing,stack(4),stack(4),stack(4)]);
  assert.equal(later.scenes[0].visual.parameters.transactions,undefined);
  assert.deepEqual(counts(later).slice(1),[3,5,6]);
  assert.deepEqual(later.scenes.slice(1).flatMap(s=>s.visual.parameters.transactions.map(t=>t.resultingBalance)),[3,5,7,6]);
  // The increments in the repeated revision fixture must come from the script.
  const first=await example(['Start with three coins.','Earn one coin.','Keep the balance.',
    'Earn one more coin.'],[stack(3),stack(4),stack(4),stack(5)]);
  assert.deepEqual(counts(first),[3,4,4,5]);
  replies.push([depositPatch(6)],[stack(7),stack(7),stack(8)]);
  const second=await reviseStoryboard(JSON.parse(JSON.stringify(first)),finance,'Start with six coins',first.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(second),[6,7,7,8]);
  assert.deepEqual(counts(first),[3,4,4,5]);
  assert.deepEqual(JSON.parse(lastPrompt.split('\n').at(-1)).scenes.map(s=>s.title),['earn','reinvest','grow']);
  // Legacy coin stacks have no marker. Other redraws can use account graphics instead of coins.
  const legacy=structuredClone(first);
  for (const scene of legacy.scenes) delete scene.visual.parameters.balanceDependent;
  replies.push([depositPatch(6)],[stack(7),stack(7),stack(8)]);
  const updatedLegacy=await reviseStoryboard(legacy,finance,'Start with six coins',legacy.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(updatedLegacy),[6,7,7,8]);
  assert.ok(revisedDeposit.scenes.slice(1).every(s=>s.visual.parameters.balanceDependent));
  replies.push([depositPatch(6)],[stack(7),stack(7),stack(8)]);
  const updatedAccount=await reviseStoryboard(revisedDeposit,finance,'Start with six coins',revisedDeposit.scenes[0].id,'mock',signal);
  // None of these account scenes specifies an increment. Reject invented growth.
  assert.deepEqual(counts(updatedAccount),[6,6,6,6]);
  for (const [initial, revision, expected] of [
    ['Add one coin.', 'Remove one coin.', [3,2,2,3]],
    ['Earn 1 more.', 'Earn 2 more.', [3,5,5,6]],
  ]) {
    const earning=(words,n)=>({...qualitative[1],shot:'custom',illustration:stack(n).illustration,
      narration:words+' '+qualitative[1].narration});
    const original=structuredClone(first);
    original.scenes[1].narration=initial+' '+qualitative[1].narration;
    replies.push([earning(revision,expected[1])],[stack(4),stack(5)]);
    const next=await reviseStoryboard(original,finance,revision,original.scenes[1].id,'mock',signal);
    assert.deepEqual(counts(next),expected);
    assert.deepEqual(next.scenes[1].visual.parameters.transactions,[{
      startingBalance:3,operation:expected[1]===2?'subtract':'add',
      amount:Math.abs(expected[1]-3),resultingBalance:expected[1],
    }]);
    assert.deepEqual(counts(original),[3,4,4,5]);
  }
  replies.push([{...qualitative[1],shot:'custom',illustration:stack(2).illustration,
    narration:'Remove four coins. '+qualitative[1].narration}]);
  await assert.rejects(reviseStoryboard(first,finance,'Remove four coins',first.scenes[1].id,'mock',signal),
    /coin calculation in scene 2/);
  assert.deepEqual(counts(first),[3,4,4,5]);
  const patience='One important idea is patience. ';
  replies.push([{...qualitative[1],narration:patience+qualitative[1].narration}]);
  const ordinary=await reviseStoryboard(balance,finance,'Mention patience',balance.scenes[1].id,'mock',signal);
  assert.deepEqual(ordinary.scenes.map(s=>s.visual),balance.scenes.map(s=>s.visual));
  replies.push([{...depositPatch(6),narration:patience+depositPatch(6).narration}]);
  const unchanged=await reviseStoryboard(second,finance,'Mention patience',second.scenes[0].id,'mock',signal);
  assert.deepEqual(counts(unchanged),[6,7,7,8]);
  assert.equal(replies.length,0);
});

test('account guidance cannot authorize a conflicting result in the same scene',async()=>{
  const {outputFiles}=await build({entryPoints:['app/coin-ledger.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {ledger}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const tip='Saving more money helps you reach your goal.';
  const reject=i=>assert.fail('invalid scene '+i);
  const opening={narration:'Start with four coins.'};
  const legacy=narration=>ledger([opening,{narration}],reject);
  const structured=narration=>ledger([{narration:'{{coins}} '+narration,coinSteps:[{operation:'set',amount:4}]}],reject);
  assert.equal(legacy(tip)[1][0].operation,'hold');
  assert.equal(structured(tip)[0][0].resultingBalance,4);
  for(const claim of ['You now have twice as many.', 'Your funds have vanished.', 'You have no savings left.']){
    assert.throws(()=>legacy(tip+' '+claim),/scene 2/);
    assert.throws(()=>legacy(claim+' '+tip),/scene 2/);
    assert.throws(()=>structured(tip+' '+claim),/scene 1/);
  }
});

test('legacy and structured holds share the same teaching catalog and fail closed at export',async()=>{
  const {outputFiles}=await build({
    stdin:{contents:"export * from './app/coin-ledger.ts'; export * from './app/coin-narration.ts';",resolveDir:process.cwd()},
    format:'esm',platform:'node',bundle:true,write:false,
  });
  const {ledger,teachingPrompts,guidedTemplate}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const start={narration:'Start with four coins.'};
  const reject=i=>assert.fail('invalid scene '+i);
  const hold={operation:'hold',amount:0};
  for(const text of [...teachingPrompts,guidedTemplate('hold',1,3,0).slice('{{coins}}'.length).trim()]){
    const imported=ledger([start,{narration:text}],reject);
    const planned=ledger([start,{narration:'{{coins}} '+text,coinSteps:[hold]}],reject);
    assert.deepEqual(imported,planned);
  }
  const uncertain=[start,{narration:'A new explanation outside the catalog.'},{narration:'Add two coins.'}];
  const flagged=[];
  const rows=ledger(uncertain,reject,i=>flagged.push(i));
  assert.deepEqual(flagged,[2]);
  assert.equal(rows[2][0].resultingBalance,6);
  assert.throws(()=>ledger(uncertain,reject),/scene 2/);
  assert.throws(()=>ledger([start,{narration:'Remove five coins.'}],reject,()=>{}),/scene 2/);
});

test('financial quantities exclude ordinary counts and time references',()=>{
  const detects=narration=>needsCustomAmounts('Compound interest',[{title:'Step 1',narration}]);
  for(const text of ['One important idea is patience.', 'Two friends save for 3 years.', 'Review one lesson at a time.']) {
    assert.equal(detects(text),false,text);
  }
  for(const text of ['Ten original coins earn one additional coin.', 'Deposit $600.', 'A rate of five percent.', '3 coins', 'The balance grows to 120.', 'Earn 2.5% annually.']) {
    assert.equal(detects(text),true,text);
  }
});

test('financial plans survive a bridge measurement without treating physical loads as money',async()=>{
  const {outputFiles}=await build({entryPoints:['app/coin-ledger.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {ledger,hasCoinLedger}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const bridge={narration:'Add seven coins to the flat bridge.',bridgeMeasurements:[{kind:'load'}]};
  assert.equal(hasCoinLedger([bridge]),false);
  assert.equal(hasCoinLedger([{narration:'Count the three coins on the table.'}]),false);
  const plan=[
    {narration:'{{coins}}',coinSteps:[{operation:'set',amount:3}]},
    bridge,
    {narration:'{{coins}}',coinSteps:[{operation:'multiply',amount:2}]},
  ];
  assert.equal(hasCoinLedger(plan),true);
  const reject=i=>assert.fail('unexpected rejection in scene '+i);
  const rows=ledger(plan,reject);
  assert.deepEqual(rows[1],[]);
  assert.equal(rows[2][0].resultingBalance,6);
  assert.throws(()=>ledger(plan.with(1,{narration:'Multiply by three.'}),reject),/scene 2/);
});

test('legacy transaction ranges preserve reasons and order through recalculation',async()=>{
  const {outputFiles}=await build({entryPoints:['app/coin-ledger.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {ledger,legacyCoinPlan,describeCoins}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const reject=i=>assert.fail('invalid scene '+i);
  const initial={narration:'Start with three coins.'};
  const narration='The balance doubles to six coins because your employer matches your savings. Add two coins for gardening.';
  const rows=ledger([initial,{narration}],reject);
  const upgraded=legacyCoinPlan(narration,rows[1]);
  const updated=ledger([{narration:'{{coins}}',coinSteps:[{operation:'set',amount:4}]},upgraded],reject);
  assert.deepEqual(updated[1].map(step=>step.resultingBalance),[8,10]);
  assert.equal(describeCoins(upgraded.narration,updated[1]),
    'Multiply the balance by 2. The balance is now 8 coins because your employer matches your savings. Add 2 coins for gardening. The balance is now 10 coins.');
  assert.throws(()=>ledger([initial,{narration:'The balance doubles. You now have nothing.'}],reject),/scene 2/);
});

test('teaching prompts cannot hide a second balance assertion',async()=>{
  const {outputFiles}=await build({entryPoints:['app/coin-ledger.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {ledger}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const check=line=>ledger([{narration:'{{coins}} '+line,coinSteps:[{operation:'set',amount:8}]}],()=>assert.fail('invalid'));
  for(const line of ['Learn how to save more money.','Find out how to save more coins.','Learn more about saving money.','Read more about your savings.','Find out more about coins.']){
    assert.equal(check(line)[0][0].resultingBalance,8);
  }
  for(const line of ['Learn more about why the balance did not change.','You now have nothing.',
    'The balance remained the same.','Learn more about saving money. The account is empty.']){
    assert.throws(()=>check(line),/invalid/);
  }
});

test('constrained coin templates reject arbitrary prose even when it contains no financial keywords', async()=>{
  const {outputFiles}=await build({entryPoints:['app/coin-narration.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {allowedTemplate,guidedTemplate,teachingPrompts}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  for(const operation of ['set','add','subtract','multiply','hold']){
    const steps=[{operation,amount:operation==='hold'?0:2}];
    const template=guidedTemplate(operation,1,4,8);
    assert.ok(allowedTemplate(template,steps));
    assert.ok(!template.includes('Record the gift'));
    assert.equal(allowedTemplate('{{coins}} Record the gift in your notebook.',steps),operation==='multiply');
    for(const prompt of teachingPrompts) assert.ok(allowedTemplate(template+' '+prompt,steps));
    for(const extra of ['The jar is bare.','Everything disappeared.','Invented prose.','You have run out of coins.']){
      assert.equal(allowedTemplate(template+' '+extra,steps),false);
    }
  }
});

test('continuous motion respects cue, delay, travel limits and late frames', () => {
  const rotor={shape:'fan',color:'white',width:32,height:44,x:27,y:37,action:'spin',delay:20};
  const wire={shape:'line',color:'cyan',points:[0,0,45,0,45,100,100,100],x:50,y:50,width:46,height:26,action:'flow',delay:20};
  const bulb={...rotor,x:73,y:63,shape:'bulb',action:'beat'};
  const drawing={style:'blueprint',objects:[wire,rotor,bulb]};
  assert.ok(isIllustration(drawing));
  assert.equal(draw(drawing,-1),draw(drawing,36));
  assert.match(draw(drawing,300),/stroke-dashoffset="-132"/);
  for (const part of drawing.objects) {
    assert.notDeepEqual(illustrationPose(part,300,450),illustrationPose(part,311,450));
  }
  for (const part of [{...wire,points:[20,20,20,20]},{...rotor,action:'flow'},{...rotor,action:'shuttle'}]) {
    assert.equal(isIllustration({...drawing,objects:[part,bulb]}),false);
  }
  const piston={...rotor,action:'shuttle',dx:80,delay:0};
  const plan={...drawing,objects:[piston,bulb]};
  assert.equal(isIllustration(plan),false);
  const fitted=fitGeneratedIllustration(plan).objects[0];
  assert.equal(illustrationPose(fitted,60,450).x,82);
  assert.equal(illustrationPose(fitted,120,450).x,27);
});
