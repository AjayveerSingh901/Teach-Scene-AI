export const original = {
  title: 'How a simple circuit works',
  scenes: [
    {
      id: 'open',
      title: 'Start with the gap',
      mode: 'open',
      cue: 'open circuit',
      narration: 'A flashlight starts with three things: a battery, a switch, and a bulb. The wires connect them in a loop, but the switch can leave a small gap. A loop with a gap is called an open circuit. With that gap, there is no continuous path for current, so the bulb stays dark.',
    },
    {
      id: 'close',
      title: 'Close the switch',
      mode: 'close',
      cue: 'close the switch',
      narration: 'Now imagine pressing the button on the flashlight. When you close the switch, its metal contacts touch and complete the path. Current can now pass through the bulb, which lights up. The battery, bulb, and wires were already there. The thing that changed was the connection at the gap.',
    },
    {
      id: 'battery',
      title: 'The battery drives current',
      mode: 'battery',
      cue: 'voltage difference',
      narration: 'A closed path lets current flow, and the battery gives it a push. The two terminals of the battery have a voltage difference. That difference drives current around the circuit. The bulb converts some of the electrical energy transferred to it into light, and some into heat.',
    },
    {
      id: 'flow',
      title: 'Follow the loop',
      mode: 'flow',
      cue: 'follow the path',
      narration: 'To check a circuit drawing, begin at one terminal and follow the path. Go along the wire, through the bulb and switch, and back to the other terminal. The highlight traces conventional current around the loop. Try tracing it yourself. If your finger reaches a gap, you have found an open circuit.',
    },
    {
      id: 'recap',
      title: 'Predict the bulb',
      mode: 'recap',
      cue: 'open the switch again',
      narration: 'Now predict what will happen if you open the switch again. The path breaks, so the bulb goes dark even though the battery is still connected to the wires. That is the idea to remember: the battery drives current, the loop gives it a path, and the switch makes or breaks that path.',
    },
  ],
};

export function reviseSample(storyboard) {
  const [first, ...rest] = storyboard.scenes;
  const opening = 'Imagine you pick up a flashlight in a dark room. Inside it, three parts work together: a battery, a switch, and a bulb.';
  return {
    ...storyboard,
    scenes: [{...first, narration: first.narration.replace(/^.*?\./u, opening)}, ...rest],
  };
}
