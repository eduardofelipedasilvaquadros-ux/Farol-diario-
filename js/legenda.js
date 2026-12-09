// Monta a legenda do Farol a partir dos indicadores (mesmo modelo do Farol atual).
// Campos vazios viram "?", assim nada é inventado.
(function () {
  'use strict';

  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const num = (v) => (v == null || v === '' ? '?' : v);
  const per = (v) => (v == null ? '?' : v + '%');
  const pl = (n, um, varios) => (Number(n) === 1 ? um : varios);
  const dataBR = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '?');

  function diaAnterior(iso) {
    const d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }

  // ind: { data (AAAA-MM-DD), mes_programadas, mes_realizadas, d1_programadas, d1_realizadas,
  //        hoje_total, hoje_realizadas, notas_total, destaque }
  function montarLegenda(ind) {
    const d1Total = Number(ind.d1_programadas) || 0;
    const d1Real = Number(ind.d1_realizadas) || 0;
    const hjTotal = Number(ind.hoje_total) || 0;
    const hjReal = Number(ind.hoje_realizadas) || 0;
    const mesPct = pct(ind.mes_realizadas, ind.mes_programadas);
    const d1Pct = pct(d1Real, d1Total);
    const d1Pend = d1Total - d1Real;
    const dataHoje = ind.data || '';
    const dataD1 = dataHoje ? diaAnterior(dataHoje) : '';

    const linhas = [
      `🚦 *Farol de Manutenção – ${dataBR(dataHoje)}*`,
      '',
      '📊 *Execução P3M do mês*',
      '',
      `${num(ind.mes_programadas)} ${pl(ind.mes_programadas, 'ordem programada', 'ordens programadas')}`,
      `${num(ind.mes_realizadas)} ${pl(ind.mes_realizadas, 'ordem realizada', 'ordens realizadas')}`,
      `*${per(mesPct)} de execução*`,
      '',
      `📌 *Programação D-1 | ${dataBR(dataD1)}*`,
      '',
      `${num(ind.d1_programadas)} ${pl(d1Total, 'ordem programada', 'ordens programadas')}`,
      `${num(ind.d1_realizadas)} ${pl(d1Real, 'realizada', 'realizadas')} e ${d1Pend} ${pl(d1Pend, 'pendente', 'pendentes')}`,
      `*${per(d1Pct)} de execução*`,
      '',
      `📋 *Programação de hoje | ${dataBR(dataHoje)}*`,
      '',
      `${num(ind.hoje_total)} ${pl(hjTotal, 'ordem programada', 'ordens programadas')}`,
      `${num(ind.hoje_realizadas)} ${pl(hjReal, 'realizada', 'realizadas')} até o momento`,
      `*${per(pct(hjReal, hjTotal))} de execução parcial*`,
      '',
      '⚠️ *Notas de Segurança (ZS)*',
      '',
      `${num(ind.notas_total)} ${pl(ind.notas_total, 'nota aberta', 'notas abertas')}. Vamos priorizar as que já passaram do prazo de 24 horas e sinalizar ao PCM qualquer impedimento.`,
      '',
      '🚨 *Prioridades do dia*',
      '',
      '✅ Executar a programação de hoje e registrar a baixa das ordens concluídas',
      '✅ Priorizar as notas de segurança com prazo vencido',
      '✅ Comunicar impedimentos ao PCM e à liderança durante o turno',
      '',
    ];
    if (ind.destaque && String(ind.destaque).trim()) {
      linhas.push('📣 *Destaque do dia*', '', String(ind.destaque).trim(), '');
    }
    linhas.push(
      '📢 *Alinhamento com o time*',
      '',
      'Antes de encerrar o turno, revisem as ordens sob sua responsabilidade. Precisamos manter o Farol atualizado para acompanhar a execução e avançar rumo à meta de *90% do P3M no fechamento do mês*. 🔧'
    );
    return linhas.join('\n');
  }

  window.FarolLegenda = { montarLegenda, diaAnterior, dataBR };
})();
