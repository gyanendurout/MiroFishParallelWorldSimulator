CREATE TABLE "kg_chunk_extractions" (
	"scenario_id" uuid NOT NULL,
	"seed_document_id" uuid NOT NULL,
	"chunk_index" integer NOT NULL,
	"extraction" jsonb NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kg_chunk_extractions_pk" PRIMARY KEY("scenario_id","seed_document_id","chunk_index")
);
--> statement-breakpoint
ALTER TABLE "kg_chunk_extractions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kg_chunk_extractions" ADD CONSTRAINT "kg_chunk_extractions_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kg_chunk_extractions" ADD CONSTRAINT "kg_chunk_extractions_seed_document_id_seed_documents_id_fk" FOREIGN KEY ("seed_document_id") REFERENCES "public"."seed_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kg_chunk_extractions_seed_idx" ON "kg_chunk_extractions" USING btree ("seed_document_id");