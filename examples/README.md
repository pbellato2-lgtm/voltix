# Projetos de exemplo

Arquivos `.voltix` prontos para importar no VOLTIX. A importação sempre cria um **novo projeto**; o arquivo original não é alterado e nenhum projeto existente é sobrescrito.

## Como importar

1. Abra o dashboard (`/`).
2. Clique em **Importar .voltix**.
3. Escolha o arquivo desta pasta.
4. Abra o projeto importado e clique em **Compilar**.

O firmware vai junto no arquivo; não é preciso copiar código. A compilação real exige o toolchain descrito em [../docs/INSTALACAO.md](../docs/INSTALACAO.md).

## Arquivos

| Arquivo | Dificuldade | O que mostra |
| --- | --- | --- |
| `bluetooth-hc05.voltix` | intermediária | HC-05 no UART de hardware (D0/D1), respostas `LED=0`/`LED=1`, `LED ON`/`LED OFF`, PIN `1234`, 9600 baud. |
| `vitrine-dispositivos.voltix` | avançada | LED RGB, display de 7 segmentos, semáforo, relé, PIR, chama, solo, joystick, teclado 4×4, encoder, motor 28BYJ-48 e buzzers. |
| `entradas-motor.voltix` | intermediária | Teclado 4×4, encoder EC11, motor de passo 28BYJ-48, buzzer e LED de status, com serial para acompanhar teclas e ângulo. |

## Observações

- Os IDs internos dos projetos são históricos; ao importar, o VOLTIX gera um projeto novo com IDs novos.
- `bluetooth-hc05.voltix` usa a UART de hardware. `SoftwareSerial` não é emulado.
- O modo AT é do módulo: só o firmware escreve comandos AT no `Serial`; o painel apenas exibe as respostas.
- Os exemplos não dependem de bibliotecas externas; usam apenas o núcleo AVR.
