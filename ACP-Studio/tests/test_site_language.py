"""Exercise the local site task cards and the exact adapter, offline."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from src import engine
from templates.site_plan import plan


class SiteLanguage(unittest.TestCase):
    def build(self, **options):
        request = dict(name='Book & Tea', goal='Saturday at 3. <script>你好</script>', **options)
        project = engine.plan(plan(request), template=True)
        script = Path(__file__).resolve().parents[1] / 'templates/site_v2.py'
        with tempfile.TemporaryDirectory() as folder:
            inputs = Path(folder) / 'inputs'
            inputs.mkdir()
            for task in project['tasks']:
                job = engine.claim(project, task)
                card = {k: v for k, v in job.items() if k not in ('token', 'inputs')}
                out = Path(folder) / 'output'
                out.mkdir(parents=True)
                subprocess.run([sys.executable, '-IB', str(script)], cwd=out,
                               input=json.dumps(card).encode(), check=True, timeout=10)
                files = {task['id'] + '/' + f.name: f.read_text(encoding='utf-8') for f in out.iterdir()}
                engine.receive(project, task, job, files, 'Tested locally')
                engine.approve(project, task, task['seal'])
                out.rename(inputs / task['id'])
            self.assertEqual(project['phase'], 'review')
            self.assertIn('max-width:68ch', (inputs / 'theme/main.css').read_text(encoding='utf-8'))
            result = (inputs / 'page/index.html').read_text(encoding='utf-8')
            self.assertIn('Book &amp; Tea', result)
            self.assertIn('Saturday at 3. &lt;script&gt;你好&lt;/script&gt;', result)
            self.assertNotIn('<script>', result)
            return project, result

    def test_english(self):
        project, result = self.build(locale='en')
        self.assertEqual([t['name'] for t in project['tasks']], ['Copy', 'Design', 'Build'])
        self.assertIn('Open page/index.html', project['accept'])
        self.assertIn('<html lang="en">', result)
        self.assertIn('Switch theme', result)
        self.assertNotIn('切换深浅色', result)

    def test_default_and_unsupported(self):
        for options in ({}, {'locale': 'zh-CN'}, {'locale': 'en" onclick="bad'}):
            with self.subTest(options=options):
                project, result = self.build(**options)
                self.assertEqual([t['name'] for t in project['tasks']], ['内容', '设计', '集成'])
                self.assertIn('<html lang="zh-CN">', result)
                self.assertIn('切换深浅色', result)
                self.assertNotIn('onclick="bad', result)

    def test_non_template_cannot_inject_site_locale(self):
        request = plan(dict(name='Book', goal='Read', locale='en'))
        project = engine.plan(request)
        self.assertNotIn('siteLocale', project)

    def test_pinned_runner_and_read_only_translations(self):
        import acp
        from adapters import process, language, studio
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            app=acp.Studio(Path(d).resolve()/'trial')
            self.addCleanup(app.pool.shutdown)
            old='95794c05a1252195b11ee3830bbc4c53a54383b217173efc33ce18882e1a5e4b'
            self.assertNotEqual(old,app.site_id)
            self.assertEqual(app.sites[old],(acp.ROOT/'templates/site.py').read_bytes())
            project=app.store.create(plan(dict(name='主控 & 茶',goal='保留我的原文')),old,template=True)
            with patch.object(app,'run'):
                process.execute(app,project,'copy',1,0,0)
            state=app.store.read(project)
            self.assertEqual(state['tasks'][0]['state'],'SUBMITTED')
            self.assertEqual(state['tasks'][0]['process']['adapter'],old)
            before=json.dumps(state,ensure_ascii=False)
            data=language.project(studio.public(state),True)
            self.assertEqual(data['goal'],'保留我的原文')
            self.assertEqual(data['name'],'主控 & 茶')
            self.assertEqual(data['tasks'][0]['reason'],'Check files and test results')
            self.assertEqual(json.dumps(state,ensure_ascii=False),before)

    def test_checklist_language_and_user_text(self):
        from templates import checklist
        for locale,button in [('en','Add'),('zh-CN','添加')]:
            p=engine.plan(dict(mode='quick',locale=locale,name='Delete',goal='删除',items=['添加','Delete']),checklist)
            html=checklist.generate(p,p['tasks'][0])['index.html']
            self.assertIn(f'<html lang="{locale}">',html)
            self.assertIn(f'<button>{button}</button>',html)
            self.assertIn('["添加", "Delete"]',html)
