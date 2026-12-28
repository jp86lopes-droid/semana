(function (g) {
  const DIA = 864e5, MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  // datas em "número de dias" (UTC) para não sofrer com fuso
  const day = (y, m, d) => Math.round(Date.UTC(y, m, d) / DIA);
  const serial = s => Math.round(s) - 25569;
  const parts = n => { const x = new Date(n * DIA); return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), w: x.getUTCDay() }; };
  const hojeN = () => { const x = new Date(); return day(x.getFullYear(), x.getMonth(), x.getDate()); };
  const num = v => typeof v === 'number' ? v : 0;
  // C = Contas!A4:N146, B = Bastidores!A4:K44 (matrizes de valores)
  function montar(C, B, hoje) {
    if (String(C[0][0]).trim() !== 'Conta' || !String(C[18][0]).startsWith('Saldo da caixinha') || String(B[15][0]) !== 'Valor de cada conta')
      throw new Error('A planilha está diferente do esperado.');
    const N = Math.max(1, Math.min(7, num(B[1][1]) || 7)), meses = []; for (let m = 0; m < N; m++) meses.push(serial(B[15][1 + m]));
    const total = meses.map((_, m) => num(B[35][1 + m])), pote = meses.map((_, m) => num(B[40][1 + m]));
    const seg0 = serial(B[5][1]), inicial = num(B[0][1]), aviso = num(B[11][1]) || 3, mercado = num(B[12][1]);
    const itens = [];
    for (let r = 0; r < 16; r++) {
      const c = C[1 + r]; if (!c[0]) continue;
      for (let m = 0; m < N; m++) {
        const valor = num(B[16 + r][1 + m]); if (valor <= 0) continue;
        const p = parts(meses[m]), ult = parts(day(p.y, p.m + 1, 1) - 1).d;
        const vence = typeof c[5] === 'number' ? meses[m] + Math.min(c[5], ult) - 1 : null;
        const auto = c[6] === 'Sim' && vence !== null, ok = c[7 + m] === '✓';
        itens.push({ nome: String(c[0]), como: String(c[2] || ''), linha: 5 + r, m, valor, vence, auto, ok, pago: ok || (auto && hoje >= vence) });
      }
    }
    const h = parts(hoje), p0 = parts(meses[0]), mReal = (h.y - p0.y) * 12 + h.m - p0.m;
    const mes = Math.max(0, Math.min(N - 1, mReal));
    const saldos = meses.map((_, m) => typeof C[18][7 + m] === 'number' ? C[18][7 + m] : null);
    let ls = -1; saldos.forEach((s, m) => { if (s !== null) ls = m; });
    const caixinha = ls < 0 ? inicial : saldos[ls];
    
    const mesDe = n => { const p = parts(n); return (p.y - p0.y) * 12 + p.m - p0.m; };
    const seg = hoje < seg0 ? seg0 : hoje - (hoje - seg0) % 7, ps = parts(seg);
    const mp = Math.max(0, Math.min(N - 1, (ps.y - p0.y) * 12 + ps.m - p0.m));
    // cartão: cada linha tem valor da parcela, primeiro e último mês (fatura que vence naquele mês)
    const cartao = [];
    for (let r = 23; r < C.length; r++) {
      const c = C[r]; if (!c[0] || typeof c[1] !== 'number') continue;
      cartao.push({ linha: r + 4, nome: String(c[0]), valor: c[1], obs: String(c[2] || ''), a: mesDe(serial(c[3])), b: mesDe(serial(c[4])) });
    }
    const arred = num(B[3][1]) || 1, contasM = [], livreM = [], segs = [];
    for (let m = 0; m < N; m++) { contasM.push(num(B[33][1 + m])); segs.push(num(B[37][1 + m])); }
    // quanto pode sair por semana no mês m, com um gasto extra na fatura
    const semanaDe = (m, extra) => Math.max(0, Math.floor((total[m] - mercado - contasM[m] - (extra || 0)) / segs[m] / arred + 1e-9) * arred);
    const falta = (m, extra) => Math.max(0, contasM[m] + (extra || 0) + mercado - total[m]);
    const abertas = itens.filter(i => !i.pago && !i.auto);
    const agora = abertas.filter(i => i.vence !== null && i.vence <= hoje + aviso).sort((a, b) => a.vence - b.vence);
    const depois = abertas.filter(i => i.vence !== null && i.vence > hoje + aviso).sort((a, b) => a.vence - b.vence);
    const proxima = depois.length ? { vence: depois[0].vence, itens: depois.filter(i => i.vence === depois[0].vence) } : null;
    return { cartao, contasM, segs, semanaDe, falta, pote, mesDe, hoje, meses, total, mes, antes: hoje < meses[0], fim: mReal > N - 1, N, itens, agora, proxima, saldos, ls, caixinha, mercado,
      semana: { valor: pote[mp], prox: hoje >= seg0 && mesDe(seg + 7) < N ? pote[mesDe(seg + 7)] : null, comecou: hoje >= seg0, seg0, faltam: seg + 7 - hoje, dia: hoje < seg0 ? -1 : hoje - seg },
      // dia 1º em plena segunda: o resgate precisa vir antes do Pix das 7h30
      cedo: mes > 0 && hoje === meses[mes] && parts(hoje).w === 1, esperado: mes === 0 ? inicial - total[0] : (saldos[mes - 1] !== null ? saldos[mes - 1] - total[mes] : null),
      proxResgate: mes < N - 1 && mReal <= N - 1 ? { data: meses[mes + 1], valor: total[mes + 1], m: mes + 1 } : null };
  }
  // fecha dia 22: compra do dia 22 em diante cai na fatura que vence dois meses depois
  function faturaDe(dia) { const p = parts(dia); return day(p.y, p.m + (p.d >= 22 ? 2 : 1), 1); }
  const toSerial = n => n + 25569;
  function status(v, hoje) { const n = v - hoje; return n < 0 ? 'Atrasada' : n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : 'Vence em ' + n + ' dias'; }
  function valorBR(t) {
    t = String(t).replace(/[R$\s]/g, ''); if (!/^\d[\d.,]*$/.test(t)) return null;
    if (t.includes(',')) { if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(t)) return null; t = t.replace(/\./g, '').replace(',', '.'); }
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    else if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    return Number(t);
  }
  const brl = n => (n < 0 ? '−' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: Math.abs(n % 1) > .004 ? 2 : 0, maximumFractionDigits: 2 });
  // Lembretes mensais: dia 1º e cada dia de vencimento (véspera + dia). Sem valores nem nomes de contas no link.
  function lembretes(st, url) {
    const dias = [...new Set(st.itens.filter(i => !i.auto && i.vence !== null).map(i => parts(i.vence).d))].sort((a, b) => a - b);
    const f0 = parts(st.meses[st.N - 1]), fim = parts(day(f0.y, f0.m + 1, 1) - 1), ate = '' + fim.y + String(fim.m + 1).padStart(2, '0') + fim.d + 'T235959Z';
    const ev = (id, titulo, n, hora, regra) => {
      const p = parts(n), b = '' + p.y + String(p.m + 1).padStart(2, '0') + String(p.d).padStart(2, '0');
      const q = new URLSearchParams({ action: 'TEMPLATE', text: titulo, dates: b + 'T' + hora + '0000/' + b + 'T' + hora + '1500', ctz: 'America/Sao_Paulo', details: 'Abra o app: ' + url, recur: 'RRULE:' + regra + ';UNTIL=' + ate });
      return { id, titulo, link: 'https://calendar.google.com/calendar/render?' + q };
    };
    const ini = Math.max(st.hoje + 1, st.meses[0]);
    const mensal = (id, t, ds, h) => { let n = ini; while (!ds.includes(parts(n).d)) n++; return ev(id, t, n, h || '09', 'FREQ=MONTHLY;BYMONTHDAY=' + ds.join(',')); };
    let seg = ini; while (parts(seg).w !== 1) seg++;
    return [Object.assign(mensal('d1', 'Dia 1º: resgatar da caixinha', [1], '07'), { quando: 'Todo dia 1º, às 7h' })]
      .concat(dias.map(d => Object.assign(mensal('p' + d, 'Pagar as contas do dia ' + d, d > 1 ? [d - 1, d] : [1]), { quando: d > 1 ? 'Dias ' + (d - 1) + ' e ' + d + ', às 9h' : 'Dia 1º, às 9h' })))
      .concat([Object.assign(ev('seg', 'Segunda: conferir o Pix da semana no Itaú', seg, '08', 'FREQ=WEEKLY;BYDAY=MO'), { quando: 'Toda segunda, às 8h' })]);
  }
  g.Logic = { faturaDe, toSerial, montar, status, valorBR, brl, parts, hojeN, day, MES, lembretes };
})(typeof window === 'undefined' ? globalThis : window);
