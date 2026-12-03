import { editorTab, publishProject } from '../lib.mjs';
// E2E-04 · create a project, upload a model and publish
export default {
  name: 'create a project, upload a model and publish',
  tags: ['studio'],
  async run({ p, base, model, state }) {
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Car');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
    state.projectUrl = p.url().split('?')[0];
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });
  },
};
