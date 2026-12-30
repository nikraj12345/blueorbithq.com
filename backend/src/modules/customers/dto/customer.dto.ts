import { PartialType } from '@nestjs/swagger';
import { CustomerType, PropertyType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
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
import { LowerTrim, Trim } from '../../../common/dto/transforms';

const MAX_RUPEES = 2_000_000_000;

export class CreateCustomerDto {
  @Trim()
  @IsString()
  @Length(2, 120)
  name: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  phone: string;

  @Trim()
  @IsOptional()
  @IsString()
  alternatePhone?: string;

  @LowerTrim()
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsArray()
  @ArrayMaxSize(5)
  @IsEnum(CustomerType, { each: true })
  types: CustomerType[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUPEES)
  budgetMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUPEES)
  budgetMax?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  preferredLocations?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(PropertyType, { each: true })
  preferredPropertyTypes?: PropertyType[];

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  ownerId?: string;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

export class ListCustomersQuery extends PaginationQueryDto {
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @IsOptional()
  @IsUUID()
  ownerId?: string;
}
