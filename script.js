/**
 * Vida Verde ERP — Frontend
 * Usuários (login/cadastro), produtos, fornecedores e ordens carregados via fetch da API.
 */

const API_BASE = 'http://localhost:5180/api';
const TOKEN_SEGURANCA_ADM = 'HORTITECH2026';
/** Senha aplicada a registros legados sem campo senha no JSON. */
const SENHA_PADRAO_LEGADO = '123';
const USERNAMES_GERENTE_LEGADO = new Set(['admin', 'helena']);

let faturamentoMensal = 361.50;
let clientesAtendidos = 10;
let proximoNumeroOrdem = 1011;

/** Usuários carregados de clientes.json (clientes + gerentes). */
let usuariosApi = [];

let bancoProdutos = [];
let bancoFornecedores = [];
let historicoVendas = [];
let bancoOrdensCompra = [];
let carrinho = [];
let usuarioLogado = null;
let apiOnline = false;

/** Wrapper fetch com tratamento de erro JSON da API. */
async function apiRequest(metodo, caminho, corpo) {
    const opcoes = {
        method: metodo,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
    };
    if (corpo !== undefined) opcoes.body = JSON.stringify(corpo);

    const resposta = await fetch(`${API_BASE}${caminho}`, opcoes);
    if (!resposta.ok) {
        let mensagem = `Erro ${resposta.status}`;
        try {
            const erro = await resposta.json();
            if (erro.mensagem) mensagem = erro.mensagem;
        } catch (_) { /* corpo não JSON */ }
        throw new Error(mensagem);
    }
    if (resposta.status === 204) return null;
    return resposta.json();
}

function mapProdutoApi(p) {
    return { id: p.id, nome: p.nome, unidade: p.unidade, preco: p.preco, estoque: p.estoque };
}

function mapFornecedorApi(f) {
    return { id: f.id, nome: f.nome, documento: f.documento, segmento: f.segmento };
}

function inferirPerfilLegado(u) {
    const perfilInformado = (u.perfil ?? u.Perfil ?? '').toString().trim().toLowerCase();
    if (perfilInformado === 'cliente' || perfilInformado === 'gerente') return perfilInformado;

    const username = (u.username ?? u.Username ?? '').toString().trim().toLowerCase();
    if (USERNAMES_GERENTE_LEGADO.has(username)) return 'gerente';

    const nome = (u.nome ?? u.Nome ?? '').toString().toLowerCase();
    if (nome.includes('gerente') || nome.includes('administrador')) return 'gerente';

    return 'cliente';
}

/**
 * Normaliza resposta da API (camelCase/PascalCase) e aplica defaults para usuários legados sem senha/perfil.
 */
function mapUsuarioApi(u) {
    const username = (u.username ?? u.Username ?? '').toString().trim().toLowerCase();
    const senhaBruta = (u.senha ?? u.Senha ?? u.password ?? u.Password ?? '').toString().trim();

    return {
        id: u.id ?? u.Id,
        nome: (u.nome ?? u.Nome ?? '').toString().trim(),
        username,
        email: (u.email ?? u.Email ?? '').toString().trim(),
        telefone: (u.telefone ?? u.Telefone ?? '').toString().trim(),
        senha: senhaBruta || SENHA_PADRAO_LEGADO,
        perfil: inferirPerfilLegado(u),
        ativo: u.ativo ?? u.Ativo ?? true
    };
}

function obterUsuariosPorPerfil(perfil) {
    return usuariosApi.filter((u) => u.perfil === perfil);
}

/** Monta payload do POST /api/clientes com nomes esperados pelo backend. */
function montarPayloadCadastroUsuario({ nome, username, senha, perfil, email = '', telefone = '' }) {
    return {
        nome: nome.trim(),
        username: username.trim().toLowerCase(),
        senha: senha,
        perfil: perfil.trim().toLowerCase(),
        email: email.trim(),
        telefone: telefone.trim(),
        ativo: true
    };
}

function credenciaisValidas(usuario, username, senhaInformada, perfilSelecionado) {
    return (
        usuario.username === username &&
        usuario.perfil === perfilSelecionado &&
        usuario.senha === senhaInformada.trim()
    );
}

/** Carrega todos os usuários (clientes e gerentes) de GET /api/clientes. */
async function carregarUsuariosApi() {
    const dados = await apiRequest('GET', '/clientes');
    usuariosApi = dados.map(mapUsuarioApi);
    return usuariosApi;
}

function mapOrdemApi(o) {
    return { numero: o.numero, data: o.data, cliente: o.cliente, itens: o.itens, total: o.total };
}

/**
 * Sincroniza caches locais com a API (produtos, fornecedores, clientes, ordens, dashboard).
 * Se a API estiver offline, usa dados de contingência mínimos para demonstração.
 */
async function sincronizarDadosApi() {
    try {
        await carregarUsuariosApi();

        const [produtos, fornecedores, ordens, dashboard] = await Promise.all([
            apiRequest('GET', '/produtos'),
            apiRequest('GET', '/fornecedores'),
            apiRequest('GET', '/compras/ordens'),
            apiRequest('GET', '/compras/dashboard')
        ]);

        bancoProdutos = produtos.map(mapProdutoApi);
        bancoFornecedores = fornecedores.map(mapFornecedorApi);
        bancoOrdensCompra = ordens.map(mapOrdemApi);
        historicoVendas = [...bancoOrdensCompra];
        faturamentoMensal = dashboard.faturamentoMensal;
        clientesAtendidos = dashboard.quantidadeVendas;
        apiOnline = true;
        return true;
    } catch (erro) {
        console.warn('API indisponível, usando dados locais de contingência:', erro.message);
        apiOnline = false;
        if (bancoProdutos.length === 0) {
            bancoProdutos = [
                { id: 1, nome: 'Morango Selecionado', unidade: 'Bandeja (6 un)', preco: 12.5, estoque: 38 },
                { id: 2, nome: 'Batata Doce', unidade: 'KG', preco: 4.8, estoque: 95 },
                { id: 3, nome: 'Maçã Gala', unidade: 'KG', preco: 8.9, estoque: 72 }
            ];
            bancoFornecedores = [
                { id: 1, nome: 'Fazenda Vale Verde Ltda', documento: '12.345.678/0001-90', segmento: 'Folhagens' },
                { id: 2, nome: 'Cooperativa Central Citros', documento: '98.765.432/0001-10', segmento: 'Frutas Cítricas' }
            ];
            historicoVendas = [{ data: '16/05/2026 10:14', cliente: 'Felipe Queiroz', itens: 'Morango x2', total: 25.0 }];
            bancoOrdensCompra = [...historicoVendas.map((v, i) => ({ numero: 1001 + i, ...v }))];
        }
        return false;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await carregarUsuariosApi();
    } catch (erro) {
        console.warn('Não foi possível carregar usuários:', erro.message);
    }
    await sincronizarDadosApi();
});

function verificarExigenciaToken() {
    const perfil = document.getElementById('cad-perfil').value;
    const campoToken = document.getElementById('campo-token-adm');
    if (perfil === 'gerente') campoToken.classList.remove('d-none');
    else campoToken.classList.add('d-none');
}

function alternarFormularios(exibirCadastro) {
    if (exibirCadastro) {
        document.getElementById('bloco-login').classList.add('d-none');
        document.getElementById('bloco-cadastro').classList.remove('d-none');
    } else {
        document.getElementById('bloco-cadastro').classList.add('d-none');
        document.getElementById('bloco-login').classList.remove('d-none');
    }
}

/** Cadastro de usuário via POST /api/clientes (persistido em clientes.json). */
async function registrarUsuario() {
    const nome = document.getElementById('cad-nome').value.trim();
    const username = document.getElementById('cad-username').value.trim().toLowerCase();
    const password = document.getElementById('cad-password').value;
    const perfil = document.getElementById('cad-perfil').value;
    const tokenDigitado = document.getElementById('cad-token').value;

    if (!nome || !username || !password) {
        alert('Preencha todos os campos obrigatórios!');
        return;
    }

    if (perfil === 'gerente' && tokenDigitado !== TOKEN_SEGURANCA_ADM) {
        alert('Chave Administrativa inválida!');
        return;
    }

    if (!apiOnline) {
        alert('API indisponível. Inicie o backend para cadastrar usuários.');
        return;
    }

    if (usuariosApi.some((u) => u.username === username)) {
        alert('Usuário já cadastrado!');
        return;
    }

    try {
        const payload = montarPayloadCadastroUsuario({
            nome,
            username,
            senha: password,
            perfil
        });
        await apiRequest('POST', '/clientes', payload);
        await carregarUsuariosApi();
        alert('Conta criada com sucesso! Faça login com o usuário cadastrado.');
    } catch (erro) {
        alert(erro.message);
        return;
    }

    document.getElementById('cad-nome').value = '';
    document.getElementById('cad-username').value = '';
    document.getElementById('cad-password').value = '';
    document.getElementById('cad-token').value = '';
    alternarFormularios(false);
}

/** Valida credenciais contra usuariosApi (carregados da API) e abre o painel correspondente. */
async function efetuarLogin() {
    const username = document.getElementById('login-username').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;
    const perfilSelecionado = document.getElementById('login-perfil').value;

    if (!username || !password) {
        alert('Informe usuário e senha.');
        return;
    }

    try {
        await carregarUsuariosApi();
    } catch (_) {
        alert('Não foi possível carregar usuários. Verifique se a API está em execução (dotnet run na porta 5180).');
        return;
    }

    if (usuariosApi.length === 0) {
        alert('Nenhum usuário encontrado na base. Verifique o arquivo clientes.json.');
        return;
    }

    try {
        await sincronizarDadosApi();
    } catch (_) {
        /* login não depende de produtos/ordens */
    }

    const conta = usuariosApi.find((u) =>
        credenciaisValidas(u, username, password, perfilSelecionado)
    );

    if (!conta) {
        alert('Credenciais incorretas! Confira usuário, senha e perfil selecionado.');
        return;
    }

    if (!conta.ativo) {
        alert('Acesso bloqueado por pendências financeiras.');
        return;
    }

    usuarioLogado = conta;
    document.getElementById('tela-login').classList.add('d-none');

    if (conta.perfil === 'cliente') {
        document.getElementById('nome-usuario-cliente').innerText = `| Cliente: ${conta.nome}`;
        document.getElementById('tela-cliente').classList.remove('d-none');
        mudarAbaCliente('aba-comprar', document.getElementById('tab-comprar-btn'));
    } else if (conta.perfil === 'gerente') {
        document.getElementById('nome-usuario-gerente').innerText = `Logado como: ${conta.nome}`;
        document.getElementById('tela-gerente').classList.remove('d-none');
        mudarAbaGerente('aba-dashboard', document.getElementById('aba-dashboard-btn'));
    }
}

function logout() {
    document.getElementById('tela-cliente').classList.add('d-none');
    document.getElementById('tela-gerente').classList.add('d-none');
    document.getElementById('tela-login').classList.remove('d-none');
    usuarioLogado = null;
    carrinho = [];
}

function mudarAbaCliente(abaId, elementoBotao) {
    document.querySelectorAll('.aba-cliente-conteudo').forEach((aba) => aba.classList.add('d-none'));
    document.getElementById(abaId).classList.remove('d-none');

    document.querySelectorAll('#abas-cliente-container .nav-link').forEach((btn) =>
        btn.classList.remove('active')
    );
    if (elementoBotao) elementoBotao.classList.add('active');

    if (abaId === 'aba-comprar') renderizarVitrineCliente();
}

/** Estoque exibido na vitrine desconta itens já no carrinho (ainda não finalizados). */
function obterEstoqueDisponivelVisual(id) {
    const prod = bancoProdutos.find((p) => p.id === id);
    if (!prod) return 0;
    const itemNoCarrinho = carrinho.find((c) => c.id === id);
    let estoqueDescontado = prod.estoque;
    if (itemNoCarrinho) estoqueDescontado -= itemNoCarrinho.qtd;
    return estoqueDescontado;
}

function renderizarVitrineCliente() {
    const vitrine = document.getElementById('vitrine-produtos');
    if (!vitrine) return;
    vitrine.innerHTML = '';

    bancoProdutos.forEach((prod) => {
        const estoqueDisponivel = obterEstoqueDisponivelVisual(prod.id);
        const tr = document.createElement('tr');
        tr.className = 'border-bottom';
        tr.innerHTML = `
            <td class="fw-bold text-muted">${String(prod.id).padStart(3, '0')}</td>
            <td class="fw-semibold">${prod.nome}</td>
            <td><span class="badge bg-light text-dark border">${prod.unidade}</span></td>
            <td class="fw-bold ${estoqueDisponivel <= 5 ? 'text-danger' : 'text-success'}">${estoqueDisponivel}</td>
            <td>R$ ${prod.preco.toFixed(2)}</td>
            <td>
                <input type="number" id="qtd-compra-${prod.id}" class="form-control form-control-sm text-center" value="1" min="1" max="${estoqueDisponivel}">
            </td>
            <td class="text-end">
                <button onclick="adicionarAoCarrinho(${prod.id})" class="btn btn-sm btn-success fw-bold" ${estoqueDisponivel <= 0 ? 'disabled' : ''}>COMPRAR</button>
            </td>
        `;
        vitrine.appendChild(tr);
    });
}

function adicionarAoCarrinho(id) {
    const produto = bancoProdutos.find((p) => p.id === id);
    const qtdInformada = parseFloat(document.getElementById(`qtd-compra-${id}`).value);
    const estoqueDisponivel = obterEstoqueDisponivelVisual(id);

    if (isNaN(qtdInformada) || qtdInformada <= 0) return;

    if (qtdInformada > estoqueDisponivel) {
        alert(`Quantidade acima do saldo disponível! Saldo líquido atual: ${estoqueDisponivel}`);
        return;
    }

    const itemCarrinho = carrinho.find((c) => c.id === id);
    if (itemCarrinho) itemCarrinho.qtd += qtdInformada;
    else {
        carrinho.push({
            id: produto.id,
            nome: produto.nome,
            unidade: produto.unidade,
            preco: produto.preco,
            qtd: qtdInformada
        });
    }
    renderizarCarrinho();
    renderizarVitrineCliente();
}

function alterarQtdUnitarioCarrinho(id, alteracao) {
    const item = carrinho.find((c) => c.id === id);
    if (!item) return;

    item.qtd += alteracao;
    if (item.qtd <= 0) {
        removerTotalDoCarrinho(id);
        return;
    }

    const produtoOriginal = bancoProdutos.find((p) => p.id === id);
    if (item.qtd > produtoOriginal.estoque) {
        alert('Capacidade limite estocada atingida!');
        item.qtd = produtoOriginal.estoque;
    }
    renderizarCarrinho();
    renderizarVitrineCliente();
}

function removerTotalDoCarrinho(id) {
    carrinho = carrinho.filter((item) => item.id !== id);
    renderizarCarrinho();
    renderizarVitrineCliente();
}

function renderizarCarrinho() {
    const corpoCarrinho = document.getElementById('carrinho-itens');
    const totalCarrinho = document.getElementById('carrinho-total');
    if (!corpoCarrinho) return;
    corpoCarrinho.innerHTML = '';

    let total = 0;
    carrinho.forEach((item) => {
        const subtotal = item.preco * item.qtd;
        total += subtotal;
        const tr = document.createElement('tr');
        tr.className = 'border-bottom border-secondary text-light';
        tr.innerHTML = `
            <td>${item.nome}</td>
            <td>${item.qtd}</td>
            <td class="text-warning">R$ ${subtotal.toFixed(2)}</td>
            <td class="text-end">
                <button onclick="alterarQtdUnitarioCarrinho(${item.id}, -1)" class="btn btn-sm btn-outline-warning py-0 px-2 fw-bold">-</button>
                <button onclick="removerTotalDoCarrinho(${item.id})" class="btn btn-sm btn-danger py-0 px-2 fw-bold ms-1">X</button>
            </td>
        `;
        corpoCarrinho.appendChild(tr);
    });
    totalCarrinho.innerText = `R$ ${total.toFixed(2)}`;
}

/**
 * Checkout: POST /api/compras/finalizar — gera ordem, baixa estoque e atualiza dashboard.
 */
async function finalizarCompraCliente() {
    if (carrinho.length === 0) {
        alert('Carrinho vazio!');
        return;
    }

    if (!apiOnline) {
        alert('API indisponível. Execute "dotnet run" na pasta Backend/VidaVerde.Api (porta 5180) e abra o index.html por duplo clique.');
        return;
    }

    try {
        const payload = {
            cliente: usuarioLogado.nome,
            itens: carrinho.map((item) => ({ produtoId: item.id, quantidade: item.qtd }))
        };

        const resultado = await apiRequest('POST', '/compras/finalizar', payload);
        const ordem = resultado.ordem;

        resultado.produtosAtualizados.forEach((pApi) => {
            const local = bancoProdutos.find((p) => p.id === pApi.id);
            if (local) local.estoque = pApi.estoque;
        });

        const novaOrdem = mapOrdemApi(ordem);
        bancoOrdensCompra.push(novaOrdem);
        historicoVendas.push(novaOrdem);

        const dashboard = await apiRequest('GET', '/compras/dashboard');
        faturamentoMensal = dashboard.faturamentoMensal;
        clientesAtendidos = dashboard.quantidadeVendas;

        document.getElementById('modal-num-ordem').innerText = `#${ordem.numero}`;
        document.getElementById('modal-data-ordem').innerText = ordem.data;
        document.getElementById('modal-total-ordem').innerText = `R$ ${ordem.total.toFixed(2)}`;
        document.getElementById('modal-ordem').classList.remove('d-none');

        proximoNumeroOrdem = ordem.numero + 1;
        carrinho = [];
        renderizarCarrinho();
        renderizarVitrineCliente();
    } catch (erro) {
        alert(erro.message);
    }
}

function fecharModalOrdem() {
    document.getElementById('modal-ordem').classList.add('d-none');
}

async function mudarAbaGerente(idAba, elementoBotao) {
    document.querySelectorAll('.aba-conteudo').forEach((aba) => aba.classList.add('d-none'));
    document.getElementById(idAba).classList.remove('d-none');

    document.querySelectorAll('#abas-gerente-container .nav-link').forEach((btn) =>
        btn.classList.remove('active')
    );
    if (elementoBotao) elementoBotao.classList.add('active');

    if (idAba === 'aba-clientes' && apiOnline) {
        try {
            await carregarUsuariosApi();
        } catch (_) { /* mantém cache */ }
    }

    await sincronizarDadosApi();
    atualizarPainelGerente();
}

/** Renderiza dashboard, tabelas de clientes (API), produtos, faturamento, ordens e fornecedores. */
async function atualizarPainelGerente() {
    if (apiOnline) {
        try {
            const dashboard = await apiRequest('GET', '/compras/dashboard');
            faturamentoMensal = dashboard.faturamentoMensal;
            clientesAtendidos = dashboard.quantidadeVendas;
        } catch (_) { /* mantém cache */ }
    }

    document.getElementById('gerente-faturamento').innerText = `R$ ${faturamentoMensal.toFixed(2)}`;
    document.getElementById('gerente-clientes').innerText =
        historicoVendas.length > 0 ? `R$ ${(faturamentoMensal / historicoVendas.length).toFixed(2)}` : 'R$ 0,00';
    document.getElementById('gerente-qtd-fornecedores').innerText = bancoFornecedores.length;

    const totalPatrimonio = bancoProdutos.reduce((acc, current) => acc + current.preco * current.estoque, 0);
    if (document.getElementById('patrimonio-estoque')) {
        document.getElementById('patrimonio-estoque').innerText = `R$ ${totalPatrimonio.toFixed(2)}`;
    }

    const totalTicket = historicoVendas.length > 0 ? faturamentoMensal / historicoVendas.length : 0;
    if (document.getElementById('ticket-medio-faturamento')) {
        document.getElementById('ticket-medio-faturamento').innerText = `R$ ${totalTicket.toFixed(2)}`;
    }

    renderizarTabelasUsuarios();

    const tabelaProdutos = document.getElementById('gerente-tabela-produtos');
    if (tabelaProdutos) {
        tabelaProdutos.innerHTML = '';
        bancoProdutos.forEach((prod) => {
            const tr = document.createElement('tr');
            tr.className = 'border-bottom';
            tr.innerHTML = `
                <td class="ps-4 fw-bold text-muted">${String(prod.id).padStart(3, '0')}</td>
                <td class="fw-semibold">${prod.nome}</td>
                <td><span class="badge bg-light text-dark border">${prod.unidade}</span></td>
                <td>R$ ${prod.preco.toFixed(2)}</td>
                <td class="fw-bold ${prod.estoque < 10 ? 'text-danger' : 'text-success'}">${prod.estoque}</td>
                <td class="pe-4 text-end">
                    <button onclick="alterarEstoqueManual(${prod.id}, 5)" class="btn btn-sm btn-outline-success py-0 px-2">+</button>
                    <button onclick="alterarEstoqueManual(${prod.id}, -5)" class="btn btn-sm btn-outline-danger py-0 px-2">-</button>
                </td>
            `;
            tabelaProdutos.appendChild(tr);
        });
    }

    const tabelaFaturamento = document.getElementById('gerente-tabela-faturamento');
    if (tabelaFaturamento) {
        tabelaFaturamento.innerHTML = '';
        historicoVendas.forEach((venda) => {
            const tr = document.createElement('tr');
            tr.className = 'border-bottom';
            tr.innerHTML = `
                <td class="ps-4 text-muted small">${venda.data}</td>
                <td class="fw-semibold">${venda.cliente}</td>
                <td class="small">${venda.itens}</td>
                <td class="pe-4 text-end fw-bold text-success">R$ ${venda.total.toFixed(2)}</td>
            `;
            tabelaFaturamento.appendChild(tr);
        });
    }

    renderizarTabelaOrdensFiltrada(bancoOrdensCompra);

    const tabelaFornecedores = document.getElementById('gerente-tabela-fornecedores');
    if (tabelaFornecedores) {
        tabelaFornecedores.innerHTML = '';
        bancoFornecedores.forEach((forn) => {
            const tr = document.createElement('tr');
            tr.className = 'border-bottom';
            tr.innerHTML = `
                <td class="ps-4 fw-semibold">${forn.nome}</td>
                <td>${forn.documento}</td>
                <td class="pe-4 text-end"><span class="badge bg-light text-dark border">${forn.segmento}</span></td>
            `;
            tabelaFornecedores.appendChild(tr);
        });
    }
}

function renderizarTabelaOrdensFiltrada(listaOrdens) {
    const tabelaOrdens = document.getElementById('gerente-tabela-ordens');
    if (!tabelaOrdens) return;
    tabelaOrdens.innerHTML = '';

    if (listaOrdens.length === 0) {
        tabelaOrdens.innerHTML =
            '<tr><td colspan="5" class="text-center p-4 text-muted">Nenhuma ordem de compra encontrada com este critério.</td></tr>';
        return;
    }

    listaOrdens.forEach((ordem) => {
        const tr = document.createElement('tr');
        tr.className = 'border-bottom';
        tr.innerHTML = `
            <td class="ps-4 fw-bold text-primary">#${ordem.numero}</td>
            <td class="text-muted small">${ordem.data}</td>
            <td class="fw-semibold">${ordem.cliente}</td>
            <td class="small">${ordem.itens}</td>
            <td class="pe-4 text-end fw-bold text-success">R$ ${ordem.total.toFixed(2)}</td>
        `;
        tabelaOrdens.appendChild(tr);
    });
}

/** Busca ordens na API com filtro opcional por número. */
async function filtrarOrdensGerente() {
    const termoBusca = document.getElementById('busca-ordem-input').value.trim();

    if (apiOnline) {
        try {
            const caminho = termoBusca ? `/compras/ordens?numero=${encodeURIComponent(termoBusca)}` : '/compras/ordens';
            const ordens = await apiRequest('GET', caminho);
            renderizarTabelaOrdensFiltrada(ordens.map(mapOrdemApi));
            return;
        } catch (_) { /* fallback local */ }
    }

    if (termoBusca === '') renderizarTabelaOrdensFiltrada(bancoOrdensCompra);
    else {
        const filtradas = bancoOrdensCompra.filter((o) => o.numero.toString().includes(termoBusca));
        renderizarTabelaOrdensFiltrada(filtradas);
    }
}

/** Alterna entre Clientes Cadastrados e Usuários Internos (somente painel gerente). */
function mudarAbaUsuarios(tipo, elementoBotao) {
    const painelClientes = document.getElementById('painel-clientes-cadastrados');
    const painelInternos = document.getElementById('painel-usuarios-internos');
    if (!painelClientes || !painelInternos) return;

    const exibirClientes = tipo === 'clientes';
    painelClientes.classList.toggle('d-none', !exibirClientes);
    painelClientes.classList.toggle('show', exibirClientes);
    painelClientes.classList.toggle('active', exibirClientes);

    painelInternos.classList.toggle('d-none', exibirClientes);
    painelInternos.classList.toggle('show', !exibirClientes);
    painelInternos.classList.toggle('active', !exibirClientes);

    document.querySelectorAll('#usuarios-subtabs .nav-link').forEach((btn) => {
        btn.classList.remove('active');
        btn.setAttribute('aria-selected', 'false');
    });
    if (elementoBotao) {
        elementoBotao.classList.add('active');
        elementoBotao.setAttribute('aria-selected', 'true');
    }
}

/** Preenche as tabelas exclusivas: clientes (perfil cliente) e internos (perfil gerente). */
function renderizarTabelasUsuarios() {
    const clientes = obterUsuariosPorPerfil('cliente');
    const internos = obterUsuariosPorPerfil('gerente');

    const badgeClientes = document.getElementById('badge-qtd-clientes');
    const badgeInternos = document.getElementById('badge-qtd-internos');
    if (badgeClientes) badgeClientes.textContent = clientes.length;
    if (badgeInternos) badgeInternos.textContent = internos.length;

    const tabelaClientes = document.getElementById('gerente-tabela-clientes');
    if (tabelaClientes) {
        tabelaClientes.innerHTML = '';
        if (clientes.length === 0) {
            tabelaClientes.innerHTML =
                '<tr><td colspan="6" class="text-center p-4 text-muted">Nenhum cliente cadastrado.</td></tr>';
        } else {
            clientes.forEach((cli) => {
                const tr = document.createElement('tr');
                tr.className = 'border-bottom';
                tr.innerHTML = `
                    <td class="ps-4 fw-semibold">${cli.nome}</td>
                    <td>${cli.username}</td>
                    <td class="small text-muted">${cli.email || '—'}</td>
                    <td class="small">${cli.telefone || '—'}</td>
                    <td><span class="badge ${cli.ativo ? 'bg-success' : 'bg-danger'}">${cli.ativo ? 'Liberado' : 'Bloqueado'}</span></td>
                    <td class="pe-4 text-end">
                        <button onclick="alternarStatusCliente(${cli.id})" class="btn btn-sm ${cli.ativo ? 'btn-outline-danger' : 'btn-outline-success'}">
                            ${cli.ativo ? 'Bloquear' : 'Desbloquear'}
                        </button>
                    </td>
                `;
                tabelaClientes.appendChild(tr);
            });
        }
    }

    const tabelaInternos = document.getElementById('gerente-tabela-internos');
    if (tabelaInternos) {
        tabelaInternos.innerHTML = '';
        if (internos.length === 0) {
            tabelaInternos.innerHTML =
                '<tr><td colspan="6" class="text-center p-4 text-muted">Nenhum usuário interno cadastrado.</td></tr>';
        } else {
            internos.forEach((usr) => {
                const tr = document.createElement('tr');
                tr.className = 'border-bottom';
                tr.innerHTML = `
                    <td class="ps-4 fw-semibold">${usr.nome}</td>
                    <td>${usr.username}</td>
                    <td class="small text-muted">${usr.email || '—'}</td>
                    <td class="small">${usr.telefone || '—'}</td>
                    <td><span class="badge ${usr.ativo ? 'bg-success' : 'bg-secondary'}">${usr.ativo ? 'Ativo' : 'Inativo'}</span></td>
                    <td class="pe-4 text-end"><span class="badge bg-warning text-dark">Gerente / Interno</span></td>
                `;
                tabelaInternos.appendChild(tr);
            });
        }
    }
}

/** Bloqueia/desbloqueia cliente na API (PUT) e atualiza usuariosApi. */
async function alternarStatusCliente(idCliente) {
    const cliente = usuariosApi.find((c) => c.id === idCliente && c.perfil === 'cliente');
    if (!cliente) return;

    const novoAtivo = !cliente.ativo;

    if (!apiOnline) {
        alert('API indisponível.');
        return;
    }

    try {
        const atualizado = await apiRequest('PUT', `/clientes/${idCliente}`, { ativo: novoAtivo });
        Object.assign(cliente, mapUsuarioApi(atualizado));
    } catch (erro) {
        alert(erro.message);
        return;
    }

    renderizarTabelasUsuarios();
}

/** Ajuste de estoque pelo gerente via PATCH /api/produtos/{id}/estoque. */
async function alterarEstoqueManual(id, valor) {
    if (apiOnline) {
        try {
            const atualizado = await apiRequest('PATCH', `/produtos/${id}/estoque`, { delta: valor });
            const local = bancoProdutos.find((p) => p.id === id);
            if (local) local.estoque = atualizado.estoque;
            await atualizarPainelGerente();
            return;
        } catch (erro) {
            alert(erro.message);
            return;
        }
    }

    const prod = bancoProdutos.find((p) => p.id === id);
    if (prod) {
        if (prod.estoque + valor < 0) {
            alert('Quantidade abaixo de zero não é permitida!');
            return;
        }
        prod.estoque += valor;
        atualizarPainelGerente();
    }
}

/** Cadastro de produto via POST /api/produtos. */
async function gerenteCadastrarProduto() {
    const nome = document.getElementById('prod-nome').value.trim();
    const unidade = document.getElementById('prod-unidade').value;
    const preco = parseFloat(document.getElementById('prod-preco').value);
    const qtd = parseFloat(document.getElementById('prod-qtd').value);

    if (!nome || isNaN(preco) || isNaN(qtd)) {
        alert('Preencha todos os campos do produto!');
        return;
    }

    if (apiOnline) {
        try {
            const criado = await apiRequest('POST', '/produtos', {
                nome,
                unidade,
                preco,
                estoque: qtd
            });
            bancoProdutos.push(mapProdutoApi(criado));
            document.getElementById('form-produto').reset();
            await atualizarPainelGerente();
            alert('Produto inserido com sucesso!');
            return;
        } catch (erro) {
            alert(erro.message);
            return;
        }
    }

    const novoId = bancoProdutos.length > 0 ? Math.max(...bancoProdutos.map((p) => p.id)) + 1 : 1;
    bancoProdutos.push({ id: novoId, nome, unidade, preco, estoque: qtd });
    document.getElementById('form-produto').reset();
    atualizarPainelGerente();
    alert('Produto inserido com sucesso!');
}

/** Homologação de fornecedor via POST /api/fornecedores. */
async function gerenteCadastrarFornecedor() {
    const nome = document.getElementById('forn-nome').value.trim();
    const documento = document.getElementById('forn-doc').value.trim();
    const segmento = document.getElementById('forn-seg').value.trim();

    if (!nome || !documento || !segmento) {
        alert('Preencha todos os campos do fornecedor!');
        return;
    }

    if (apiOnline) {
        try {
            const criado = await apiRequest('POST', '/fornecedores', { nome, documento, segmento });
            bancoFornecedores.push(mapFornecedorApi(criado));
            document.getElementById('form-fornecedor').reset();
            await atualizarPainelGerente();
            alert('Fornecedor homologado!');
            return;
        } catch (erro) {
            alert(erro.message);
            return;
        }
    }

    bancoFornecedores.push({ nome, documento, segmento });
    document.getElementById('form-fornecedor').reset();
    atualizarPainelGerente();
    alert('Fornecedor homologado!');
}
