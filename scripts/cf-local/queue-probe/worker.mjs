export default {
  async queue(batch) { for (const m of batch.messages) console.log(`[queue-probe] ${JSON.stringify(m.body)}`); batch.ackAll(); },
  fetch() { return new Response('queue probe'); },
};
