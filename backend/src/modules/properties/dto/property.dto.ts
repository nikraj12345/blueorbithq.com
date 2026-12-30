import { PartialType } from '@nestjs/swagger';
import { Furnishing, ListingType, PropertyStatus, PropertyType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { LowerTrim, ToBoolean, Trim } from '../../../common/dto/transforms';

const MAX_RUPEES = 2_000_000_000;

export class CreatePropertyDto {
  @Trim()
  @IsString()
  @Length(3, 160)
  title: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsEnum(ListingType)
  listingType: ListingType;

  @IsEnum(PropertyType)
  propertyType: PropertyType;

  @IsOptional()
  @IsEnum(PropertyStatus)
  status?: PropertyStatus;

  /** Sale price, or monthly rent for RENT listings (₹) */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RUPEES)
  price: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUPEES)
  securityDeposit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  maintenance?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(20)
  bhk?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  carpetAreaSqft?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  builtUpAreaSqft?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-5)
  @Max(200)
  floor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  totalFloors?: number;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  facing?: string;

  @IsOptional()
  @IsEnum(Furnishing)
  furnishing?: Furnishing;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50)
  parking?: number;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  projectName?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Locality is required' })
  @MaxLength(120)
  locality: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'City is required' })
  @MaxLength(80)
  city: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  pincode?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  reraNumber?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  features?: string[];

  @Trim()
  @IsString()
  @Length(2, 120)
  ownerName: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Owner phone is required' })
  ownerPhone: string;

  @LowerTrim()
  @IsOptional()
  @IsEmail()
  ownerEmail?: string;

  @IsOptional()
  @IsUUID()
  assignedToId?: string | null;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}

export class UpdatePropertyDto extends PartialType(CreatePropertyDto) {}

export class ListPropertiesQuery extends PaginationQueryDto {
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsEnum(ListingType)
  listingType?: ListingType;

  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @IsOptional()
  @IsEnum(PropertyStatus)
  status?: PropertyStatus;

  @Trim()
  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  bhk?: number;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @ToBoolean()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsIn(['newest', 'priceAsc', 'priceDesc'])
  sort?: 'newest' | 'priceAsc' | 'priceDesc';
}
