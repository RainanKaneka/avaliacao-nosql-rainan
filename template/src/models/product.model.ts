import { Schema, model } from 'mongoose';

// Modelagem documental de Product com validações, normalização e referência a Category (referencing).
// Tags são mantidas embutidas (embedding) como array de strings por serem dados pequenos lidos junto ao produto.
const productSchema = new Schema(
  {
    nome: {
      type: String,
      required: [true, 'O nome do produto é obrigatório.'],
      trim: true,
      minlength: [2, 'O nome deve ter pelo menos 2 caracteres.'],
      maxlength: [100, 'O nome deve ter no máximo 100 caracteres.'],
    },
    descricao: {
      type: String,
      trim: true,
      maxlength: [500, 'A descrição deve ter no máximo 500 caracteres.'],
    },
    preco: {
      type: Number,
      required: [true, 'O preço é obrigatório.'],
      min: [0, 'O preço não pode ser negativo.'],
    },
    estoque: {
      type: Number,
      required: [true, 'O estoque é obrigatório.'],
      default: 0,
      min: [0, 'O estoque não pode ser negativo.'],
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: 'O estoque deve ser um número inteiro.',
      },
    },
    ativo: {
      type: Boolean,
      default: true,
    },
    categoriaId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'A categoria (categoriaId) é obrigatória.'],
    },
    tags: [{ type: String, trim: true, maxlength: 50 }],
  },
  { timestamps: true },
);

// Índice composto útil para consultas recorrentes por categoria e situação.
productSchema.index({ categoriaId: 1, ativo: 1 });
// Índice composto auxiliar para consultas por situação e faixa de preço.
productSchema.index({ ativo: 1, preco: 1 });

export const Product = model('Product', productSchema);
