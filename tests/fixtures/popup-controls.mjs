import assert from 'node:assert/strict';
// Native toolbar popups appear as CDP targets, not Playwright Page events.
export async function prepareFromPopup(browserCdp, id) {
  let popupTarget;
  for (let attempt = 0; attempt < 50; attempt++) {
    const targets = (
      await browserCdp.send('Target.getTargets', { filter: [{}] })
    ).targetInfos;
    popupTarget = targets.find(
      (target) =>
        target.type === 'page' &&
        target.url === `chrome-extension://${id}/popup.html`,
    );
    if (popupTarget) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(popupTarget, 'Toolbar action must open the popup');
  const { sessionId } = await browserCdp.send('Target.attachToTarget', {
    targetId: popupTarget.targetId,
    flatten: false,
  });
  let sequence = 0;
  const evaluate = (expression) =>
    new Promise((resolve, reject) => {
      const requestId = ++sequence;
      const timer = setTimeout(() => {
        browserCdp.off('Target.receivedMessageFromTarget', receive);
        reject(new Error('Popup evaluation timed out'));
      }, 5000);
      const receive = (event) => {
        if (event.sessionId !== sessionId) return;
        const reply = JSON.parse(event.message);
        if (reply.id !== requestId) return;
        clearTimeout(timer);
        browserCdp.off('Target.receivedMessageFromTarget', receive);
        if (reply.error || reply.result?.exceptionDetails)
          reject(new Error('Popup evaluation failed'));
        else resolve(reply.result?.result?.value);
      };
      browserCdp.on('Target.receivedMessageFromTarget', receive);
      void browserCdp
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({
            id: requestId,
            method: 'Runtime.evaluate',
            params: { expression, returnByValue: true, userGesture: true },
          }),
        })
        .catch(reject);
    });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    ready = await evaluate(
      '!!document.querySelector("#prepare:not(:disabled)")',
    );
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Popup preparation must become available');
  await evaluate('document.querySelector("#prepare").click(); true');
}
