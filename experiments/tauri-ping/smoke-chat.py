"""Start packaged Tauri WKWebView + pinned Pi under a disposable HOME, without the gateway."""
import json
import os
import pathlib
import plistlib
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

bundle = pathlib.Path(os.environ.get('EGOROV_PILOT_APP', pathlib.Path(__file__).resolve().parents[2] / 'dist/tauri-lab/Egorov Shell Lab.app'))
exe = bundle / 'Contents/MacOS/egorov-shell-lab'


class Model(BaseHTTPRequestHandler):
    calls = 0
    jobs = 0
    checks = []

    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        allowed = {tool['function']['name'] for tool in body.get('tools', [])}
        if 'TAURI_AUTOMATION_SMOKE' in json.dumps(body['messages'][-1]):
            type(self).jobs += 1
            if allowed:
                self.checks.append('unattended job exposed tools')
                self.send_error(400, self.checks[-1])
                return
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.end_headers()
            chunk = {'id':'job-fixture', 'object':'chat.completion.chunk', 'created':1, 'model':'pilot',
                     'choices':[{'index':0, 'delta':{'content':'TAURI_AUTOMATION_OK'}, 'finish_reason':'stop'}]}
            self.wfile.write(('data: ' + json.dumps(chunk) + '\n\ndata: [DONE]\n\n').encode())
            return
        type(self).calls += 1
        call = self.calls
        if call == 1 and 'NATIVE_ATTACHMENT_SMOKE' not in json.dumps(body['messages']):
            self.checks.append('file picker text not received')
            self.send_error(400, self.checks[-1])
            return
        expected = {'read', 'grep', 'find', 'ls', 'write', 'edit', 'bash', 'fixture_confirm',
                    'mcp__fixture__ping', 'egorov_todo_create', 'egorov_todo_search'}
        if expected - allowed:
            self.checks.append(f'missing tools: {sorted(expected - allowed)}')
            self.send_error(400, self.checks[-1])
            return
        results = {msg['tool_call_id']: json.dumps(msg.get('content')) for msg in body['messages'] if msg['role'] == 'tool'}
        expected_results = {2: ('read_fixture', 'TAURI_LOCAL_FILE_RESULT'),
                            3: ('shell_fixture', 'TAURI_AGENT_BASH_OK'),
                            4: ('confirm_fixture', 'TAURI_CONFIRM_OK'),
                            5: ('mcp_fixture', 'TAURI_MCP_OK')}
        if call in expected_results:
            key, value = expected_results[call]
            if value not in results.get(key, ''):
                self.checks.append(f'missing tool result: {key}')
                self.send_error(400, self.checks[-1])
                return
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()

        def chunk(delta, stop=None):
            data = {'id': f'pilot-{call}', 'object': 'chat.completion.chunk', 'created': 1, 'model': 'pilot',
                    'choices': [{'index': 0, 'delta': delta, 'finish_reason': stop}]}
            self.wfile.write(('data: ' + json.dumps(data) + '\n\n').encode())
            self.wfile.flush()

        def tools(*calls):
            chunk({'tool_calls': [{'index': i, 'id': key, 'type': 'function', 'function': {
                'name': name, 'arguments': json.dumps(args)}} for i, (key, name, args) in enumerate(calls)]})
            chunk({}, 'tool_calls')

        if call == 6:
            for i in range(100):
                try:
                    chunk({'role': 'assistant', 'content': 'LOCAL_STOP_STREAM' if i == 0 else '.'})
                except (BrokenPipeError, ConnectionResetError):
                    return
                time.sleep(.1)
            self.checks.append('fixture stream was never stopped')
            return
        if call == 1:
            chunk({'role': 'assistant', 'reasoning_content': 'TAURI_REASONING_FIXTURE'})
            time.sleep(2)
            tools(('read_fixture', 'read', {'path': 'pilot-fixture.txt'}))
        elif call == 2:
            # Leave the activity open long enough to inspect the read before the next action.
            time.sleep(2)
            tools(('write_fixture', 'write', {'path': 'created.txt', 'content': 'TAURI_CREATED\n'}),
                  ('edit_fixture', 'edit', {'path': 'pilot-fixture.txt', 'edits': [{'oldText': 'TAURI_LOCAL_FILE_RESULT', 'newText': 'TAURI_EDITED'}]}),
                  ('shell_fixture', 'bash', {'command': 'printf TAURI_AGENT_BASH_OK'}))
        elif call == 3:
            tools(('confirm_fixture', 'fixture_confirm', {}))
        elif call == 4:
            tools(('mcp_fixture', 'mcp__fixture__ping', {}), ('todo_fixture','egorov_todo_create',{'title':'Agent-created task','due':'today'}))
        else:
            chunk({'role': 'assistant', 'content': 'TAURI_'})
            chunk({'content': 'FIXTURE_OK\n\n[Проверочная **ссылка**](https://example.invalid/report?q=weekly%20digest&view=1#summary)'})
            chunk({}, 'stop')
        self.wfile.write(b'data: [DONE]\n\n')


with HTTPServer(('127.0.0.1', 0), Model) as model, tempfile.TemporaryDirectory(prefix='egorov-wk-') as tmp:
    threading.Thread(target=model.serve_forever, daemon=True).start()
    home = pathlib.Path(tmp)
    agent = home / '.pi/agent'
    agent.mkdir(parents=True)
    unrelated_login = {'type':'api_key', 'key':'synthetic-unrelated'}
    (agent / 'auth.json').write_text(json.dumps({'another-fixture-provider':unrelated_login}))
    profile = home / 'Library/Application Support/Egorov Tauri Pilot'
    workspace = home / 'fixture-project'
    workspace.mkdir()
    (home/'fixture-vault').mkdir()
    isolated=profile/'workspace'; isolated.mkdir(parents=True)
    (profile/'workspace.json').write_text(json.dumps({'cwd':str(isolated)}))
    (workspace / 'pilot-fixture.txt').write_text('TAURI_LOCAL_FILE_RESULT\n')
    (home / 'fixture-import.jsonl').write_text('\n'.join(map(json.dumps, [
        {'type':'session', 'version':3, 'id':'import-fixture', 'cwd':str(workspace), 'timestamp':'2026-12-01T00:00:00Z'},
        {'type':'message', 'id':'fixture-1', 'parentId':None, 'timestamp':'2026-12-01T00:00:00Z',
         'message':{'role':'user', 'content':[{'type':'text','text':'Synthetic dialogue import'}]}},
    ])) + '\n')
    skills = agent / 'skills' / 'fixture-guide'
    skills.mkdir(parents=True)
    (skills / 'SKILL.md').write_text('---\nname: fixture-guide\ndescription: Synthetic skill for Settings.\n---\nThis test must not execute the skill.\n')
    extensions = agent / 'extensions'
    extensions.mkdir()
    (extensions / 'confirm.ts').write_text('''
import { Type } from 'typebox';
export default pi => pi.registerTool({name: 'fixture_confirm', label: 'Fixture confirmation',
  description: 'Ask for a synthetic confirmation', parameters: Type.Object({}),
  async execute(_id, _args, _signal, _update, ctx) {
    const first = await ctx.ui.confirm('Tauri fixture: reject first', 'Synthetic prompt');
    const second = await ctx.ui.confirm('Tauri fixture: accept second', 'Synthetic prompt');
    return {content: [{type: 'text', text: !first && second ? 'TAURI_CONFIRM_OK' : 'Unexpected decision'}]};
  }});
''')
    (extensions / 'fleet.ts').write_text('''
export default pi => {
  let running = true, launched = false;
  pi.events.on('subagents:rpc:v1:request', req => {
    if (req.method === 'steer' && req.params.runId === 'fixture-run' && req.params.message === 'Fixture steering') running = false;
    if (req.method === 'spawn' && req.params.worktree === false && req.params.script?.includes('await runs.run("step-2"') && req.params.args.tasks.length === 2 && req.params.args.tasks[1].agent === 'reviewer') launched = true;
    const data = req.method === 'ping' ? {methods:['status','steer','stop','spawn'], capabilities:{asyncSpawn:true}} : {
      fleet: {entries:[]}, asyncSnapshot: {runs:[{id:'fixture-run', label:launched?'Fleet launch received':'Fleet fixture run', state:running?'running':'complete'}]}
    };
    pi.events.emit(`subagents:rpc:v1:reply:${req.requestId}`, {version:1, success:true, data});
  });
};
''')
    mcp = home / 'mcp-fixture.py'
    mcp.write_text('''
import json, sys
for line in sys.stdin:
    msg = json.loads(line)
    if 'id' not in msg:
        continue
    method = msg['method']
    if method == 'initialize':
        result = {'protocolVersion': msg['params']['protocolVersion'], 'serverInfo': {'name': 'fixture', 'version': '1.0.0'}, 'capabilities': {'tools': {}}}
    elif method == 'tools/list':
        result = {'tools': [{'name': 'ping', 'description': 'Synthetic tool', 'inputSchema': {'type': 'object', 'properties': {}}}]}
    elif method == 'tools/call':
        result = {'content': [{'type': 'text', 'text': 'TAURI_MCP_OK'}]}
    else:
        result = {}
    print(json.dumps({'jsonrpc': '2.0', 'id': msg['id'], 'result': result}), flush=True)
''')
    (agent / 'mcp.json').write_text(json.dumps({'mcpServers': {'fixture': {
        'command': '/usr/bin/python3', 'args': [str(mcp)], 'exposure': 'direct'}}}))
    snap = home / 'Library/Application Support/egorov-chat/migration-snapshots'
    snap.mkdir(parents=True)
    (snap / 'ui-1.json').write_text(json.dumps({'values': {'pi-tasks-width': '365'}}))
    (agent / 'models.json').write_text(json.dumps({'providers': {'local-fixture': {
        'baseUrl': f'http://127.0.0.1:{model.server_port}/v1', 'api': 'openai-completions',
        'apiKey': 'synthetic-placeholder', 'models': [{'id': 'pilot', 'name': 'pilot'}]}}}))
    env = {k: os.environ[k] for k in ['TMPDIR', 'PATH', 'LANG'] if k in os.environ}
    env.update(HOME=tmp, PI_CODING_AGENT_DIR=str(agent), PI_CODING_AGENT_SESSION_DIR=str(agent/'sessions'), PI_OFFLINE='1', EGOROV_LAB_TEST='1')
    app = subprocess.Popen([exe], env=env)
    result = profile / 'smoke.json'
    try:
        for _ in range(360):
            if result.exists() or app.poll() is not None:
                break
            time.sleep(.2)
        assert result.exists(), f'no native result; model calls: {Model.calls}; {Model.checks}'
        r = json.loads(result.read_text())
        assert r['ok'] and Model.calls == 6 and Model.jobs == 1 and not Model.checks, (r, Model.calls, Model.jobs, Model.checks)
        with (bundle / 'Contents/Info.plist').open('rb') as f:
            expected_build = plistlib.load(f)['CFBundleVersion']
        assert r['stage'].endswith(f'; build={expected_build}'), r
        assert (home / 'external-link-smoke').read_text().splitlines() == ['https://example.invalid/report?q=weekly%20digest&view=1#summary']
        print('OK: Markdown link handed to the system browser opener without leaving the chat')
        assert (workspace / 'pilot-fixture.txt').read_text() == 'TAURI_EDITED\n'
        assert (workspace / 'created.txt').read_text() == 'TAURI_CREATED\n'
        assert any('TAURI_FIXTURE_OK' in p.read_text() for p in (agent / 'sessions').rglob('*.jsonl'))
        try:
            urllib.request.urlopen('http://127.0.0.1:' + (profile / 'port').read_text() + '/api/pi/overview')
            raise AssertionError('unprotected API')
        except urllib.error.HTTPError as e:
            assert e.code == 403
        chrome = json.loads((home / 'chrome-smoke.json').read_text())
        print('Native chrome:', chrome)
        assert chrome['overlay'] and chrome['hiddenTitle'] and abs(chrome['x'] - 17) <= 1 and abs(chrome['y'] - 14) <= 1, chrome
        auth_file = agent / 'auth.json'
        credentials = json.loads(auth_file.read_text())
        assert credentials['another-fixture-provider'] == unrelated_login
        assert credentials['cliproxyapi']['access'] == 'sk-tauri-fixture-accepted'
        assert auth_file.stat().st_mode & 0o777 == 0o600
        assert (agent / 'cliproxyapi.json').stat().st_mode & 0o777 == 0o600
        assert len(list((agent / 'sessions/imported').glob('*.jsonl'))) == 1
        assert len(list((profile / 'exports').glob('*.html'))) == 1
        close_state = json.loads((home / 'close-smoke.json').read_text())
        assert close_state == {'labels': ['chat'], 'visible': False}, close_state
        note=(home/'fixture-vault'/'Задачи egorov Chat.md').read_text(); assert 'Agent-created task' in note
        print('OK:', r['stage'], '; chat hidden without launcher; authenticated API; fresh HOME',flush=True)
        app.terminate();app.wait(timeout=8);result.unlink()
        for _ in range(50):
            import socket
            with socket.socket() as sock:
                if sock.connect_ex(('127.0.0.1',int((profile/'port').read_text())))!=0:break
            time.sleep(.1)
        app=subprocess.Popen([exe],env=env)
        for _ in range(160):
            if result.exists() or app.poll() is not None:break
            time.sleep(.2)
        assert result.exists(), 'no Ping result after actual restart'
        second=json.loads(result.read_text());assert second['ok'] and second['stage'].startswith('Ping stayed off'),second
        print('OK:',second['stage'],flush=True)
    finally:
        app.terminate()
        app.wait(timeout=8)
        model.shutdown()
