import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

let workersConfigured = false;
let themesDefined = false;

function configureMonaco() {
  if (!workersConfigured) {
    (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
      getWorker() {
        return new EditorWorker();
      },
    };
    workersConfigured = true;
  }
  if (!themesDefined) {
    monaco.editor.defineTheme('voltix-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '7b8492', fontStyle: 'italic' },
        { token: 'keyword', foreground: '2457ff', fontStyle: 'bold' },
        { token: 'number', foreground: 'a45c00' },
        { token: 'string', foreground: '0d7a55' },
        { token: 'type', foreground: '6d47d9' },
        { token: 'identifier', foreground: '111821' },
      ],
      colors: {
        'editor.background': '#fbfbf8',
        'editor.foreground': '#111821',
        'editorLineNumber.foreground': '#a6adb6',
        'editorLineNumber.activeForeground': '#3d4652',
        'editor.lineHighlightBackground': '#f1f2ec',
        'editor.selectionBackground': '#dbe4ff',
        'editorCursor.foreground': '#2457ff',
        'editorIndentGuide.background1': '#e8e9e2',
        'editorGutter.background': '#fbfbf8',
        'editorWidget.background': '#ffffff',
        'editorWidget.border': '#e2e3dc',
        'editorSuggestWidget.background': '#ffffff',
        'editorSuggestWidget.selectedBackground': '#e9eeff',
      },
    });
    monaco.editor.defineTheme('voltix-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '7f8b9b', fontStyle: 'italic' },
        { token: 'keyword', foreground: '8aa9ff', fontStyle: 'bold' },
        { token: 'number', foreground: 'e6b567' },
        { token: 'string', foreground: '6fd6ad' },
        { token: 'type', foreground: 'b69bff' },
      ],
      colors: {
        'editor.background': '#10171f',
        'editor.foreground': '#e8eef7',
        'editorLineNumber.foreground': '#4d5a68',
        'editorLineNumber.activeForeground': '#9eabb9',
        'editor.lineHighlightBackground': '#16202b',
        'editor.selectionBackground': '#22386a',
        'editorCursor.foreground': '#6f95ff',
        'editorIndentGuide.background1': '#1f2a36',
      },
    });
    themesDefined = true;
  }
}

export function CodeEditor({
  path,
  value,
  dark,
  readOnly,
  visible,
  onChange,
  onSave,
  onCompile,
}: {
  path: string;
  value: string;
  dark: boolean;
  readOnly: boolean;
  visible: boolean;
  onChange: (value: string) => void;
  onSave?: () => void;
  onCompile?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const modelsRef = useRef(new Map<string, monaco.editor.ITextModel>());
  const pathRef = useRef(path);
  const suppressRef = useRef(false);
  const changeRef = useRef(onChange);
  const saveRef = useRef(onSave);
  const compileRef = useRef(onCompile);
  changeRef.current = onChange;
  saveRef.current = onSave;
  compileRef.current = onCompile;

  useEffect(() => {
    configureMonaco();
    const host = hostRef.current;
    if (!host) return;
    const uri = monaco.Uri.parse(`inmemory://voltix/${encodeURIComponent(path)}`);
    let model = modelsRef.current.get(path);
    if (!model || model.isDisposed()) {
      model = monaco.editor.createModel(value, 'cpp', uri);
      modelsRef.current.set(path, model);
    }
    const editor = monaco.editor.create(host, {
      model,
      theme: dark ? 'voltix-dark' : 'voltix-light',
      readOnly,
      fontSize: 13,
      lineHeight: 21,
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
      fontLigatures: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderLineHighlight: 'gutter',
      roundedSelection: true,
      padding: { top: 14, bottom: 14 },
      automaticLayout: true,
      tabSize: 2,
      insertSpaces: true,
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      wordWrap: 'off',
      bracketPairColorization: { enabled: true },
      guides: { indentation: true, bracketPairs: false },
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      scrollbar: { verticalScrollbarSize: 9, horizontalScrollbarSize: 9 },
    });
    editorRef.current = editor;
    const subscription = editor.onDidChangeModelContent(() => {
      if (suppressRef.current) return;
      changeRef.current(editor.getValue());
    });
    editor.addAction({
      id: 'voltix.save',
      label: 'Salvar projeto',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
      run: () => saveRef.current?.(),
    });
    editor.addAction({
      id: 'voltix.compile',
      label: 'Compilar firmware',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => compileRef.current?.(),
    });
    // Garante que o texto do documento atual prevaleça sobre o modelo criado.
    if (model.getValue() !== value) {
      suppressRef.current = true;
      model.setValue(value);
      suppressRef.current = false;
    }
    return () => {
      subscription.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // O editor é criado uma única vez por arquivo; atualizações são feitas nos
    // efeitos abaixo para não recriar o Monaco a cada tecla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.updateOptions({ readOnly });
    editor.updateOptions({ theme: dark ? 'voltix-dark' : 'voltix-light' });
    monaco.editor.setTheme(dark ? 'voltix-dark' : 'voltix-light');
  }, [readOnly, dark]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (pathRef.current !== path) {
      pathRef.current = path;
      const model = modelsRef.current.get(path);
      if (model) {
        suppressRef.current = true;
        editor.setModel(model);
        suppressRef.current = false;
      }
    }
    const model = editor.getModel();
    if (!model) return;
    if (model.getValue() !== value && !editor.hasTextFocus()) {
      const position = editor.getPosition();
      suppressRef.current = true;
      model.setValue(value);
      suppressRef.current = false;
      if (position) editor.setPosition(position);
    }
  }, [path, value]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => editorRef.current?.layout(), 30);
    return () => window.clearTimeout(timer);
  }, [visible]);

  return <div ref={hostRef} className="monaco-host" aria-label={`Editor de código ${path}`} />;
}
