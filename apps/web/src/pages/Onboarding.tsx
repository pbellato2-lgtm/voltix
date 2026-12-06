import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CircuitBoard, Cpu, GraduationCap, Rocket, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useProfile } from '../state/profile';
import { useToast } from '../state/toast';
import { Spinner } from '../components/ui';

export function OnboardingPage() {
  const { profile, updateProfile } = useProfile();
  const toast = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [experience, setExperience] = useState<'beginner' | 'advanced'>(profile?.experience ?? 'beginner');
  const [busy, setBusy] = useState(false);

  const finish = async (createProject: boolean) => {
    setBusy(true);
    try {
      await updateProfile({ experience, onboardingDone: true });
      if (createProject) {
        navigate('/?new=1');
      } else {
        navigate('/');
      }
    } catch (error) {
      toast.error('Não foi possível salvar suas preferências', error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    {
      eyebrow: 'passo 1 de 3',
      icon: Sparkles,
      title: 'Bem-vindo à bancada, {{name}}.',
      lead: 'O VOLTIX é um laboratório de eletrônica com três camadas independentes: o circuito, o firmware e a simulação. Elas se conversam por uma netlist de verdade.',
      body: (
        <div className="choice-grid">
          <button className={`choice-card ${experience === 'beginner' ? 'selected' : ''}`} onClick={() => setExperience('beginner')}>
            <span className="choice-icon">
              <GraduationCap size={16} />
            </span>
            <span>
              <h3>Sou iniciante</h3>
              <p>Quero templates prontos, explicações nos painéis e o caminho mais curto até o primeiro LED.</p>
            </span>
          </button>
          <button className={`choice-card ${experience === 'advanced' ? 'selected' : ''}`} onClick={() => setExperience('advanced')}>
            <span className="choice-icon">
              <Cpu size={16} />
            </span>
            <span>
              <h3>Já trabalho com eletrônica</h3>
              <p>Quero ver netlist, tensões, correntes, diagnóstico de compilação e detalhes do runtime.</p>
            </span>
          </button>
        </div>
      ),
    },
    {
      eyebrow: 'passo 2 de 3',
      icon: CircuitBoard,
      title: 'Isto não é um mockup.',
      lead: 'A interface foi desenhada para não mentir. Você sempre sabe qual placa executa de verdade e qual é apenas referência de catálogo.',
      body: (
        <div className="status-list" style={{ marginTop: 16, gap: 14 }}>
          <div className="status-row">
            <Zap size={16} style={{ color: 'var(--accent)', flex: 'none', marginTop: 1 }} />
            <span>
              <strong>Compilação real.</strong> O servidor chama <code>arduino-cli</code> + <code>avr-gcc</code>. Um HEX só é aceito depois de passar no
              parser Intel HEX com checksum.
            </span>
          </div>
          <div className="status-row">
            <Cpu size={16} style={{ color: 'var(--accent)', flex: 'none', marginTop: 1 }} />
            <span>
              <strong>Execução real.</strong> O ATmega328P roda a 16 MHz na avr8js. A UART, os timers, o ADC e os GPIOs são periféricos emulados — não há
              animação simulando piscar.
            </span>
          </div>
          <div className="status-row">
            <ShieldCheck size={16} style={{ color: 'var(--accent)', flex: 'none', marginTop: 1 }} />
            <span>
              <strong>Escopo explícito.</strong> Uno R3 e Nano têm suporte integrado. Mega, Leonardo, ESP32, Pico e outras 14 placas estão no catálogo sem
              runtime. O botão de compilar explica por que está indisponível.
            </span>
          </div>
        </div>
      ),
    },
    {
      eyebrow: 'passo 3 de 3',
      icon: Rocket,
      title: 'Comece pelo LED externo.',
      lead: 'O template monta a protoboard, o resistor de 220 Ω, o LED e os fios. Você só precisa compilar e observar — depois desmonte e monte do seu jeito.',
      body: (
        <div className="choice-grid" style={{ marginTop: 18 }}>
          <div className="choice-card" style={{ cursor: 'default' }}>
            <span className="choice-icon">
              <Check size={16} />
            </span>
            <span>
              <h3>O que já vem pronto</h3>
              <p>Circuito com 4 fios, firmware C++ real, diagnóstico elétrico e serial em 9600 baud.</p>
            </span>
          </div>
          <div className="choice-card" style={{ cursor: 'default' }}>
            <span className="choice-icon">
              <Sparkles size={16} />
            </span>
            <span>
              <h3>O que você vai ver</h3>
              <p>LED 3D com brilho vindo da corrente, formas de onda e o texto vindo da UART a cada 700 ms.</p>
            </span>
          </div>
        </div>
      ),
    },
  ];

  const current = steps[step]!;

  return (
    <div className="onboarding-shell">
      <div className="onboarding-card">
        <div className="onboarding-progress" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i <= step ? 'done' : ''} />
          ))}
        </div>
        <div className="onboarding-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Logo to="/" />
            <button className="btn btn-ghost btn-sm" onClick={() => void finish(false)} disabled={busy}>
              Pular introdução
            </button>
          </div>
          <div style={{ marginTop: 28 }}>
            <div className="eyebrow">{current.eyebrow}</div>
            <h1>{current.title.replace('{{name}}', profile?.name.split(' ')[0] ?? 'engenheiro')}</h1>
            <p className="lead">{current.lead}</p>
            {current.body}
          </div>
          <div className="onboarding-foot">
            <button className="btn btn-ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft size={14} /> Voltar
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              {step < 2 ? (
                <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)}>
                  Continuar <ArrowRight size={14} />
                </button>
              ) : (
                <>
                  <button className="btn" onClick={() => void finish(false)} disabled={busy}>
                    Abrir dashboard
                  </button>
                  <button className="btn btn-primary" onClick={() => void finish(true)} disabled={busy}>
                    {busy ? <Spinner /> : <Zap size={14} />} Criar primeiro projeto
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
