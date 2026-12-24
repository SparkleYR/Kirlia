"""Small, always-on-top desktop suggestions window for the local live service."""
from datetime import datetime, timezone
import json
from queue import Empty, Queue
from threading import Event, Thread
import tkinter as tk
from urllib.request import urlopen


def display_model(state, now=None):
    now = now or datetime.now(timezone.utc)
    captured = state.get('captured_at')
    try:
        age = (now-datetime.fromisoformat(captured)).total_seconds() if captured else float('inf')
    except (ValueError, TypeError):
        age = float('inf')
    fresh = state.get('status') == 'live' and 0 <= age < 8
    view = state.get('observation', {}) if fresh else {}
    return {'fresh': fresh, 'status': state.get('message', 'Waiting for connection') if fresh else
            ('Capture stale — advice paused' if state.get('status') == 'live' else state.get('message', 'Waiting for connection')),
            'phase': ('Match locked · ' if state.get('manual_match') else '')+view.get('phase', 'waiting').replace('_', ' '),
            'suggestions': view.get('suggestions') or view.get('decision_reference', []),
            'modes': view.get('team_modes',[]),
            'reads': view.get('team_reads') or view.get('analysis',{}).get('team_reads') or
                     view.get('reference_context',{}).get('analysis',{}).get('team_reads',[]),
            'reference':bool(not view.get('suggestions') and view.get('decision_reference')), 'warnings': view.get('warnings', []),
            'active': view.get('active', {}), 'opponent_options':view.get('opponent_options') or view.get('reference_context',{}).get('opponent_options', [])}


def show_overlay(port=8765):
    root = tk.Tk()
    root.title('Kirlia · Match suggestions')
    root.geometry('480x720')
    root.minsize(360, 400)
    root.configure(bg='#10141d')
    root.attributes('-topmost', True)
    top = tk.Frame(root, bg='#191f2c', padx=16, pady=12)
    top.pack(fill='x')
    tk.Label(top, text='KIRLIA  /  LIVE MATCH', fg='#b6a4ff', bg='#191f2c', font=('Segoe UI', 13, 'bold')).pack(anchor='w')
    pinned = tk.BooleanVar(value=True)
    tk.Checkbutton(top, text='Keep on top', variable=pinned, command=lambda: root.attributes('-topmost', pinned.get()),
                   fg='#a6afc4', bg='#191f2c', selectcolor='#191f2c', activebackground='#191f2c', activeforeground='white').pack(anchor='w')
    status = tk.Label(root, text='Connecting to Kirlia…', anchor='w', justify='left', wraplength=440,
                      fg='#a6afc4', bg='#10141d', padx=16, pady=10, font=('Segoe UI', 10))
    status.pack(fill='x')
    body = tk.Frame(root, bg='#10141d')
    body.pack(fill='both', expand=True)
    canvas = tk.Canvas(body, bg='#10141d', highlightthickness=0)
    scrollbar = tk.Scrollbar(body, orient='vertical', command=canvas.yview)
    canvas.configure(yscrollcommand=scrollbar.set)
    scrollbar.pack(side='right', fill='y')
    canvas.pack(side='left', fill='both', expand=True)
    contents = tk.Frame(canvas, bg='#10141d', padx=14)
    window = canvas.create_window((0, 0), window=contents, anchor='nw')
    contents.bind('<Configure>', lambda _: canvas.configure(scrollregion=canvas.bbox('all')))
    canvas.bind('<Configure>', lambda event: canvas.itemconfigure(window, width=event.width))
    root.bind('<MouseWheel>', lambda event: canvas.yview_scroll(-int(event.delta/120), 'units'))
    tk.Label(root, text='Visible information · no phone controls · uncertain sets stay unknown', wraplength=440,
             fg='#77839d', bg='#10141d', font=('Segoe UI', 8), pady=10).pack(fill='x')
    queue, stop = Queue(maxsize=1), Event()

    def poll():
        while not stop.is_set():
            try:
                with urlopen(f'http://127.0.0.1:{port}/api/live', timeout=5) as response:
                    state = json.load(response)
            except Exception:
                state = {'status': 'disconnected', 'message': 'Local assistant unavailable — advice paused'}
            if queue.full():
                try: queue.get_nowait()
                except Empty: pass
            queue.put_nowait(state)
            stop.wait(1.5)

    last = None

    def label(parent, text, color='#edf0fa', bold=False, size=10):
        node = tk.Label(parent, text=text, fg=color, bg=parent['bg'], justify='left', anchor='w',
                        wraplength=max(290, root.winfo_width()-64), font=('Segoe UI', size, 'bold' if bold else 'normal'))
        node.pack(fill='x', pady=3)

    def update():
        nonlocal last
        try:
            model = display_model(queue.get_nowait())
            status.configure(text=model['phase'].upper()+'  ·  '+model['status'])
            signature = json.dumps(model, sort_keys=True)
            if signature != last:
                for node in contents.winfo_children(): node.destroy()
                active = model['active']
                if active.get('own'):
                    label(contents, 'YOU  '+ ' + '.join(row['name']+(' ['+row['battle']['status']+']' if row.get('battle', {}).get('status') else '') for row in active['own']), '#a6afc4', size=9)
                if active.get('opponent'):
                    label(contents, 'FOE  '+ ' + '.join(row['name'] for row in active['opponent']), '#a6afc4', size=9)
                if model['reference']:
                    label(contents,'Last evaluated plan for this turn','#a6afc4')
                for suggestion in model['suggestions'][:1]:
                    box = tk.Frame(contents, bg='#22273a', padx=12, pady=9)
                    box.pack(fill='x', pady=6)
                    label(box, suggestion['title'], '#dfd5ff', True)
                    label(box, suggestion['why'], '#c6ccdd', size=9)
                if not model['suggestions']:
                    label(contents, 'Waiting for a recognizable decision screen.', '#a6afc4')
                if model['modes']:
                    label(contents,'Likely plans · '+' / '.join(model['modes']),'#dfd5ff',True,9)
                if model['reads']:
                    label(contents,'LIKELY BUILDS','#b6a4ff',True,9)
                    for read in model['reads']:
                        parts = [read['name'],read.get('item'),read.get('ability'),*read['signals']]
                        label(contents,' · '.join(filter(None,parts)),size=9)
                if model['opponent_options']:
                    label(contents, 'POSSIBLE OPPOSING MOVES', '#a6afc4', True, 9)
                    for foe in model['opponent_options'][:2]:
                        label(contents, foe['name']+': '+', '.join(row['move']+(' [revealed]' if row.get('revealed') else '') for row in foe.get('moves', [])[:4]), '#b5bfd4', size=9)
                label(contents, 'WATCH FOR', '#a6afc4', True, 9)
                for warning in sorted(model['warnings'], key=lambda row: {'danger':0, 'warning':1}.get(row['level'],2))[:8]:
                    color = {'danger':'#ffabb9', 'warning':'#f5cd7d'}.get(warning['level'], '#b5bfd4')
                    label(contents, '• '+warning['text'], color, size=9)
                last = signature
        except Empty:
            pass
        root.after(300, update)

    root.protocol('WM_DELETE_WINDOW', lambda: (stop.set(), root.destroy()))
    Thread(target=poll, daemon=True).start()
    root.after(100, update)
    root.mainloop()
