-- What food labels need to know about an ingredient, from its package
ALTER TABLE "Ingredient" ADD COLUMN "brand" TEXT,
ADD COLUMN "labelContents" TEXT,
ADD COLUMN "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "allergenNote" TEXT,
ADD COLUMN "gramsPerPiece" DOUBLE PRECISION,
ADD COLUMN "isPackaging" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "labelChecked" BOOLEAN NOT NULL DEFAULT false;
