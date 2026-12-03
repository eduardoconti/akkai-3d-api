import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddObservacaoItemOrcamentoEPrazoOrcamento1788200000000
  implements MigrationInterface
{
  name = 'AddObservacaoItemOrcamentoEPrazoOrcamento1788200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "item_orcamento"
      ADD COLUMN "observacao" character varying(255)
    `);
    await queryRunner.query(`
      ALTER TABLE "orcamento"
      ADD COLUMN "prazo" date
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orcamento" DROP COLUMN "prazo"`);
    await queryRunner.query(
      `ALTER TABLE "item_orcamento" DROP COLUMN "observacao"`,
    );
  }
}
