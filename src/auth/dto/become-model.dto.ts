import { IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength } from 'class-validator';

export class BecomeModelDto {
  @IsIn(['INDEPENDENT', 'AGENCY']) listingType!: 'INDEPENDENT' | 'AGENCY';
  @IsString() @MinLength(2) @MaxLength(100) displayName!: string;
  @IsOptional() @IsString() @MaxLength(180) shortDescription?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsIn(['WOMAN', 'MAN', 'TRANSGENDER', 'OTHER']) gender?: 'WOMAN' | 'MAN' | 'TRANSGENDER' | 'OTHER';
  @IsOptional() @IsIn(['STRAIGHT', 'GAY', 'BISEXUAL', 'OTHER']) orientation?: 'STRAIGHT' | 'GAY' | 'BISEXUAL' | 'OTHER';
  @IsOptional() @IsIn(['EVERYONE', 'WOMEN', 'MEN', 'TRANSGENDER']) interestedIn?: 'EVERYONE' | 'WOMEN' | 'MEN' | 'TRANSGENDER';
  @IsOptional() @IsInt() @Min(18) @Max(99) age?: number;
  @IsOptional() @IsInt() @Min(100) @Max(250) heightCm?: number;
  @IsOptional() @IsInt() @Min(30) @Max(300) weightKg?: number;
  @IsOptional() @IsString() @MaxLength(60) bodyType?: string;
  @IsOptional() @IsString() @MaxLength(80) nationality?: string;
  @IsString() @MinLength(7) @MaxLength(24) phone!: string;
  @IsOptional() @IsString() @MaxLength(24) whatsapp?: string;
  @IsString() @MinLength(5) @MaxLength(80) areaId!: string;
  @IsOptional() @IsString() @MaxLength(80) county?: string;
  @IsOptional() @IsString() @MaxLength(100) area?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) serviceIds?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) services?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) workingDays?: string[];
  @IsOptional() @IsString() @MaxLength(100) workingHours?: string;
  @IsArray() @IsIn(["INCALL", "OUTCALL"], { each: true }) meetingOptions!: ("INCALL" | "OUTCALL")[];
  @IsOptional() @IsInt() @Min(0) @Max(1000000) incallRate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000000) outcallRate?: number;
  @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(500) profilePhotoUrl!: string;
  @IsOptional() @IsArray() @IsUrl({ protocols: ['https'], require_protocol: true }, { each: true }) galleryImageUrls?: string[];
  @IsOptional() @IsUrl({ protocols: ["https"], require_protocol: true }) @MaxLength(500) introVideoUrl?: string;
  @IsOptional() @IsArray() @IsUrl({ protocols: ["https"], require_protocol: true }, { each: true }) portfolioVideoUrls?: string[];
  @IsOptional() @IsString() @MaxLength(120) agencyName?: string;
  @IsOptional() @IsEmail() @MaxLength(190) agencyEmail?: string;
  @IsOptional() @IsString() @MaxLength(500) agencyDescription?: string;
}
