import mongoose, { FilterQuery } from 'mongoose';
import { HttpError } from './http-error';

const MAX_TERM_LENGTH = 50;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseBooleanParam(value: unknown, paramName: string): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  throw new HttpError(400, `Parâmetro ${paramName} deve ser true ou false.`);
}

function parseNonNegativeNumber(value: unknown, paramName: string, integerOnly = false): number {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um número válido.`);
  }
  const raw = typeof value === 'string' ? value.trim() : String(value);
  if (raw === '') {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um número válido.`);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um número não negativo.`);
  }
  if (integerOnly && !Number.isInteger(parsed)) {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um número inteiro não negativo.`);
  }
  return parsed;
}

/**
 * Constrói filtros MongoDB explicitamente a partir de uma lista permitida de query params.
 * Suporta igualdade, comparação ($lte/$gte), intervalo, regex escapada, operadores lógicos ($and/$or) e $exists.
 * Nunca repassa req.query diretamente ao Mongoose nem aceita operadores arbitrários ($).
 */
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    throw new HttpError(400, 'Parâmetros de consulta inválidos.');
  }

  // Bloqueia tentativas de injeção de operadores MongoDB (ex.: ?preco[$gt]=0 ou ?$where=...)
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new HttpError(400, 'Operadores MongoDB arbitrários não são permitidos na consulta.');
    }
    if (value !== undefined && typeof value === 'object' && value !== null) {
      throw new HttpError(400, 'Parâmetros em formato de objeto ou com operadores não são permitidos.');
    }
  }

  const conditions: FilterQuery<unknown>[] = [];

  // Igualdade booleana: ativo=true|false
  if (query.ativo !== undefined && query.ativo !== '') {
    conditions.push({ ativo: parseBooleanParam(query.ativo, 'ativo') });
  }

  // Igualdade por categoriaId (referência ObjectId)
  if (query.categoriaId !== undefined && query.categoriaId !== '') {
    if (typeof query.categoriaId !== 'string' || !mongoose.Types.ObjectId.isValid(query.categoriaId.trim())) {
      throw new HttpError(400, 'Parâmetro categoriaId inválido.');
    }
    conditions.push({ categoriaId: new mongoose.Types.ObjectId(query.categoriaId.trim()) });
  }

  // Comparação e intervalo de estoque: estoqueMin ($gte) e estoqueMax ($lte)
  const estoqueFilter: Record<string, number> = {};
  if (query.estoqueMin !== undefined && query.estoqueMin !== '') {
    estoqueFilter.$gte = parseNonNegativeNumber(query.estoqueMin, 'estoqueMin', true);
  }
  if (query.estoqueMax !== undefined && query.estoqueMax !== '') {
    estoqueFilter.$lte = parseNonNegativeNumber(query.estoqueMax, 'estoqueMax', true);
  }
  if (
    estoqueFilter.$gte !== undefined &&
    estoqueFilter.$lte !== undefined &&
    estoqueFilter.$gte > estoqueFilter.$lte
  ) {
    throw new HttpError(400, 'estoqueMin não pode ser maior que estoqueMax.');
  }
  if (Object.keys(estoqueFilter).length > 0) {
    conditions.push({ estoque: estoqueFilter });
  }

  // Intervalo de preço: precoMin ($gte) e precoMax ($lte)
  const precoFilter: Record<string, number> = {};
  if (query.precoMin !== undefined && query.precoMin !== '') {
    precoFilter.$gte = parseNonNegativeNumber(query.precoMin, 'precoMin');
  }
  if (query.precoMax !== undefined && query.precoMax !== '') {
    precoFilter.$lte = parseNonNegativeNumber(query.precoMax, 'precoMax');
  }
  if (precoFilter.$gte !== undefined && precoFilter.$lte !== undefined && precoFilter.$gte > precoFilter.$lte) {
    throw new HttpError(400, 'precoMin não pode ser maior que precoMax.');
  }
  if (Object.keys(precoFilter).length > 0) {
    conditions.push({ preco: precoFilter });
  }

  // Busca textual com regex segura (tamanho limitado e caracteres especiais escapados)
  if (query.termo !== undefined && query.termo !== '') {
    if (typeof query.termo !== 'string') {
      throw new HttpError(400, 'Parâmetro termo deve ser textual.');
    }
    const termo = query.termo.trim();
    if (termo.length > MAX_TERM_LENGTH) {
      throw new HttpError(400, `Parâmetro termo deve ter no máximo ${MAX_TERM_LENGTH} caracteres.`);
    }
    if (termo.length > 0) {
      const safeRegex = new RegExp(escapeRegex(termo), 'i');
      conditions.push({
        $or: [{ nome: safeRegex }, { descricao: safeRegex }, { tags: safeRegex }],
      });
    }
  }

  // Filtro por tag exata
  if (query.tag !== undefined && query.tag !== '') {
    if (typeof query.tag !== 'string' || query.tag.trim().length > MAX_TERM_LENGTH) {
      throw new HttpError(400, `Parâmetro tag deve ser textual com até ${MAX_TERM_LENGTH} caracteres.`);
    }
    conditions.push({ tags: query.tag.trim() });
  }

  // Existência de campo ($exists): somenteComDescricao=true|false
  if (query.somenteComDescricao !== undefined && query.somenteComDescricao !== '') {
    const somenteComDescricao = parseBooleanParam(query.somenteComDescricao, 'somenteComDescricao');
    if (somenteComDescricao) {
      conditions.push({ descricao: { $exists: true, $nin: [null, ''] } });
    } else {
      conditions.push({
        $or: [{ descricao: { $exists: false } }, { descricao: null }, { descricao: '' }],
      });
    }
  }

  // Operador lógico: $and por padrão; modo=ou (ou modo=or) usa $or
  let modo = 'e';
  if (query.modo !== undefined && query.modo !== '') {
    if (typeof query.modo !== 'string') {
      throw new HttpError(400, 'Parâmetro modo inválido. Use "e" ou "ou".');
    }
    const normalizedModo = query.modo.trim().toLowerCase();
    if (!['e', 'and', 'ou', 'or'].includes(normalizedModo)) {
      throw new HttpError(400, 'Parâmetro modo inválido. Use "e" ou "ou".');
    }
    modo = normalizedModo;
  }

  if (conditions.length === 0) {
    return {};
  }
  if (conditions.length === 1) {
    return conditions[0];
  }
  if (modo === 'ou' || modo === 'or') {
    return { $or: conditions };
  }
  return { $and: conditions };
}
