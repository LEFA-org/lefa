// E2E-08 · the sample owner gets notified about the pin
export default {
  name: 'the sample owner gets notified about the pin',
  tags: ['3d'],
  async run({ b, base, email, ready }) {
    const p2 = ready(await (await b.newContext()).newPage());
    await p2.goto(`${base}/login`); await p2.fill('input[name=email]', 'samples@lefa.local'); await p2.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([p2.waitForURL((u) => !u.pathname.startsWith('/login')), p2.click('button[type=submit]')]);
    await p2.goto(`${base}/notifications`);
    await p2.getByText(/E2E Tester pinned a comment on/).first().waitFor({ timeout: 5000 });
    await p2.goto(`${base}/studio/feedback`);
    await p2.getByText('This piece looks loose.').first().waitFor({ timeout: 5000 });
  },
};
