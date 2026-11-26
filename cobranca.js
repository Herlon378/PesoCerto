// ========================================
// MENSALIDADE ATRASADA (app do curral e gerenciamento)
// ========================================
// O servidor diz a situação em /api/auth/me ("cobranca") e recusa com HTTP
// 402 o que não pode (só consulta: lançar; bloqueado: quase tudo). Aqui só
// mostramos isso para a pessoa:
//   atraso (1-7 dias)    faixa amarela, dá pra fechar
//   leitura (8-15 dias)  faixa laranja fixa; Nova Pesagem fica travada
//   bloqueada (16+)      tela cheia com "Pagar agora" (admin) ou "avise o administrador"
// Quem paga é o administrador, em Minha conta (PIX + "Já paguei").
(function () {
    const esc = t => String(t === undefined || t === null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const rs = v => "R$ " + (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const dataBR = d => d ? String(d).slice(0, 10).split("-").reverse().join("/") : "";
    const SVG = {
        alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"></path><path d="M12 10v4M12 17h.01"></path></svg>',
        cadeado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>',
        fechar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>'
    };
    let atual = lerGuardado();

    function lerGuardado() { try { return JSON.parse(localStorage.getItem("cobrancaEstado") || "null") || { estado: "ok" }; } catch (e) { return { estado: "ok" }; } }
    const ehAdmin = () => localStorage.getItem("usuarioPapel") === "admin";
    const travado = () => atual.estado === "leitura" || atual.estado === "bloqueada";
    window.cobrancaAtual = () => atual;

    function prepararEstilo() {
        if (document.getElementById("estiloCobranca")) return;
        let s = document.createElement("style");
        s.id = "estiloCobranca";
        s.textContent = `
        .cobFaixa { position: fixed; left: 0; right: 0; top: 0; z-index: 970; display: flex; align-items: center; gap: 10px; padding: 9px 12px; padding-top: max(9px, env(safe-area-inset-top)); box-sizing: border-box; font-size: 13.5px; line-height: 1.35; color: #fff; box-shadow: 0 6px 18px rgba(0,0,0,0.35); }
        .cobFaixa > svg { width: 20px; height: 20px; flex-shrink: 0; }
        .cobFaixa > span { flex: 1; min-width: 0; }
        .cobFaixa b { font-weight: 800; }
        .cobAtraso { background: #92400e; }
        .cobLeitura { background: #b4410f; }
        .cobFaixa button { flex-shrink: 0; margin: 0; min-height: 36px; padding: 6px 14px; border-radius: 10px; font: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; color: #111827; background: #fff; border: none; }
        .cobFaixa .cobFecharFaixa { width: 34px; min-height: 34px; padding: 0; display: flex; align-items: center; justify-content: center; color: #fff; background: rgba(255,255,255,0.16); }
        .cobFecharFaixa svg { width: 16px; height: 16px; }
        body.cobComFaixa { padding-top: var(--cobAltura, 0px) !important; }
        .cobTela { position: fixed; inset: 0; z-index: 980; display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; background: radial-gradient(circle at 50% 0%, #3b1212 0%, #0b1120 60%); color: #e5edf8; font-family: inherit; }
        .cobCaixa { width: min(100%, 440px); text-align: center; display: grid; gap: 14px; }
        .cobIcone { width: 68px; height: 68px; margin: 0 auto; display: flex; align-items: center; justify-content: center; border-radius: 22px; color: #fca5a5; background: rgba(248,113,113,0.12); border: 1px solid rgba(248,113,113,0.4); }
        .cobIcone svg { width: 34px; height: 34px; }
        .cobCaixa h2 { margin: 0; font-size: 22px; color: #fff; }
        .cobCaixa p { margin: 0; font-size: 15px; line-height: 1.5; color: #c9d3e6; }
        .cobValor { font-size: 28px; font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; }
        .cobCaixa button { margin: 0; min-height: 52px; border-radius: 14px; font: inherit; font-size: 16px; font-weight: 800; cursor: pointer; }
        .cobPagar { color: #fff; background: #16a34a; border: none; }
        .cobVerificar { color: #e5edf8; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.16); }
        .cobMiudo { font-size: 13px !important; color: #8ea0bd !important; }
        `;
        document.head.appendChild(s);
    }

    function aplicar(c) {
        atual = c && c.estado ? c : { estado: "ok" };
        try { localStorage.setItem("cobrancaEstado", JSON.stringify(atual)); } catch (e) {}
        desenhar();
    }
    window.aplicarCobranca = aplicar;

    function desenhar() {
        prepararEstilo();
        let faixa = document.getElementById("cobFaixa");
        let tela = document.getElementById("cobTela");
        if (!obterTokenSeguro() || (atual.estado !== "atraso" && atual.estado !== "leitura" && atual.estado !== "bloqueada")) {
            if (faixa) faixa.remove();
            if (tela) tela.remove();
            ajustarAltura();
            return;
        }
        if (atual.estado === "bloqueada") {
            if (faixa) faixa.remove();
            if (!tela) { tela = document.createElement("div"); tela.id = "cobTela"; tela.className = "cobTela"; tela.setAttribute("role", "alertdialog"); document.body.appendChild(tela); }
            tela.innerHTML = `<div class="cobCaixa">
                <span class="cobIcone">${SVG.cadeado}</span>
                <h2>Acesso bloqueado</h2>
                ${ehAdmin()
                    ? `<p>A mensalidade do PesoCerto está atrasada há ${atual.dias} dias${atual.vencimento ? ` (venceu em ${dataBR(atual.vencimento)})` : ""}. Pague pelo PIX e o acesso volta assim que o pagamento for confirmado.</p>
                       ${atual.valor ? `<div class="cobValor">${rs(atual.valor)}</div>` : ""}
                       ${atual.informado ? `<p>Você já avisou que pagou. Assim que for confirmado, o acesso volta sozinho.</p>` : ""}
                       <button type="button" class="cobPagar" data-cob="pagar">Pagar agora</button>`
                    : `<p>A mensalidade do PesoCerto desta fazenda está atrasada. Avise o administrador da fazenda: assim que for paga, o acesso volta.</p>`}
                <button type="button" class="cobVerificar" data-cob="verificar">Já foi pago? Verificar de novo</button>
                <p class="cobMiudo">Seus dados estão guardados e nada foi apagado. Pesagens feitas neste aparelho continuam sendo enviadas.</p>
            </div>`;
            ajustarAltura();
            return;
        }
        if (tela) tela.remove();
        let fechada = sessionStorage.getItem("cobFaixaFechada") === atual.estado + ":" + (atual.faturaId || "") ;
        if (atual.estado === "atraso" && fechada) { if (faixa) faixa.remove(); ajustarAltura(); return; }
        if (!faixa) { faixa = document.createElement("div"); faixa.id = "cobFaixa"; faixa.setAttribute("role", "status"); document.body.appendChild(faixa); }
        faixa.className = "cobFaixa " + (atual.estado === "leitura" ? "cobLeitura" : "cobAtraso");
        let texto;
        if (atual.estado === "leitura") {
            texto = ehAdmin()
                ? `<b>Só consulta:</b> mensalidade atrasada há ${atual.dias} dias. Dá para ver e imprimir, mas não lançar nada novo. Bloqueia em ${dataBR(atual.bloqueioEm)}.`
                : `<b>Só consulta:</b> a mensalidade do PesoCerto está atrasada. Avise o administrador da fazenda.`;
        } else {
            texto = ehAdmin()
                ? (atual.informado
                    ? `Você avisou que pagou a mensalidade de ${rs(atual.valor)}. Aguardando a confirmação.`
                    : `<b>Mensalidade atrasada</b> há ${atual.dias} dia${atual.dias === 1 ? "" : "s"} (${rs(atual.valor)}).${atual.seguradoAte ? "" : ` Pague até ${dataBR(diaAntes(atual.leituraEm))} para não ficar só consulta.`}`)
                : `A mensalidade do PesoCerto está atrasada. Avise o administrador da fazenda.`;
        }
        faixa.innerHTML = `${SVG.alerta}<span>${texto}</span>${ehAdmin() && !(atual.estado === "atraso" && atual.informado) ? `<button type="button" data-cob="pagar">Pagar</button>` : ""}${atual.estado === "atraso" ? `<button type="button" class="cobFecharFaixa" data-cob="fechar" aria-label="Fechar aviso">${SVG.fechar}</button>` : ""}`;
        ajustarAltura();
    }
    function diaAntes(iso) { if (!iso) return ""; let d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }
    // a faixa fica por cima do topo do app: empurra o conteúdo pra baixo
    function ajustarAltura() {
        let faixa = document.getElementById("cobFaixa");
        let h = faixa ? faixa.offsetHeight : 0;
        document.body.style.setProperty("--cobAltura", h + "px");
        document.body.classList.toggle("cobComFaixa", !!faixa);
    }
    window.addEventListener("resize", ajustarAltura);
    function obterTokenSeguro() { return typeof obterToken === "function" ? obterToken() : localStorage.getItem("sessionToken"); }

    async function verificar() {
        let token = obterTokenSeguro();
        if (!token || !navigator.onLine) return;
        try {
            let resp = await fetch(API_URL + "/api/auth/me", { headers: { "Authorization": "Bearer " + token } });
            if (resp.ok) { let d = await resp.json(); aplicar(d.cobranca || { estado: "ok" }); }
        } catch (e) {}
    }
    window.verificarCobranca = verificar;

    document.addEventListener("click", e => {
        let b = e.target.closest("[data-cob]");
        if (!b) return;
        if (b.dataset.cob === "pagar" && typeof window.abrirMinhaConta === "function") window.abrirMinhaConta();
        else if (b.dataset.cob === "verificar") { b.disabled = true; b.textContent = "Verificando…"; verificar().finally(() => { b.disabled = false; b.textContent = "Já foi pago? Verificar de novo"; }); }
        else if (b.dataset.cob === "fechar") { sessionStorage.setItem("cobFaixaFechada", atual.estado + ":" + (atual.faturaId || "")); desenhar(); }
    });

    // toda resposta do servidor: /me traz a situação; 402 = recusado por atraso
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async function (entrada, opcoes) {
        const resp = await fetchOriginal(entrada, opcoes);
        try {
            const url = typeof entrada === "string" ? entrada : (entrada && entrada.url) || "";
            if (typeof API_URL !== "undefined" && url.indexOf(API_URL) === 0) {
                if (resp.status === 402) resp.clone().json().then(j => { if (j && j.cobranca) aplicar(j.cobranca); }).catch(() => {});
                else if (resp.ok && /\/api\/auth\/me(\?|$)/.test(url)) resp.clone().json().then(j => { if (j) aplicar(j.cobranca || { estado: "ok" }); }).catch(() => {});
            }
        } catch (e) {}
        return resp;
    };

    // só consulta / bloqueado: não começa pesagem nova (a que já está em andamento termina normal)
    function travarNovaPesagem() {
        if (typeof window.abrirNovaPesagem !== "function" || window.abrirNovaPesagem.cobTravada) return;
        const original = window.abrirNovaPesagem;
        const travada = function () {
            if (travado()) {
                alert(ehAdmin()
                    ? "Só consulta: a mensalidade do PesoCerto está atrasada, então não dá para começar uma pesagem nova. Pague em Minha conta (botão de pessoa no topo) e volta na hora em que o pagamento for confirmado."
                    : "Só consulta: a mensalidade do PesoCerto está atrasada, então não dá para começar uma pesagem nova. Avise o administrador da fazenda.");
                return;
            }
            return original.apply(this, arguments);
        };
        travada.cobTravada = true;
        window.abrirNovaPesagem = travada;
    }

    function iniciar() {
        travarNovaPesagem();
        desenhar();
        setTimeout(verificar, 2500);
        setInterval(verificar, 15 * 60 * 1000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();
